import { describe, it, expect, vi } from 'vitest';
import { createLazyBaseVisitor, getLanguageTag, unescapeRdfString } from './reader-helpers.js';
import { TurtleLexer, TurtleParser } from './turtle/parser.js';
import { TurtleReader } from './turtle/reader.js';

describe('createLazyBaseVisitor', () => {
    it('builds the parser only when the first visitor validates itself, and only once', () => {
        const createParser = vi.fn(() => new TurtleParser());
        const BaseVisitor = createLazyBaseVisitor(createParser);

        expect(createParser).not.toHaveBeenCalled();

        const real = new TurtleParser().getBaseCstVisitorConstructor();
        const ruleNames: string[] = (real as any)._RULE_NAMES;

        class CompleteVisitor extends BaseVisitor {
            constructor() {
                super();
                this.validateVisitor();
            }
        }

        for (const name of ruleNames) {
            (CompleteVisitor.prototype as any)[name] = () => undefined;
        }

        new CompleteVisitor();
        new CompleteVisitor();

        expect(createParser).toHaveBeenCalledOnce();
    });

    it('reports missing rule methods like the chevrotain base visitor', () => {
        const BaseVisitor = createLazyBaseVisitor(() => new TurtleParser());
        const ChevrotainBaseVisitor = new TurtleParser().getBaseCstVisitorConstructor();

        class LazyIncomplete extends BaseVisitor {}
        class ChevrotainIncomplete extends ChevrotainBaseVisitor {}

        const lazyError = (() => { try { new LazyIncomplete().validateVisitor(); } catch (e) { return (e as Error).message; } })();
        const chevrotainError = (() => { try { new ChevrotainIncomplete().validateVisitor(); } catch (e) { return (e as Error).message; } })();

        expect(lazyError).toBeDefined();
        expect(lazyError!.replaceAll('LazyIncomplete', 'X')).toBe(chevrotainError!.replaceAll('ChevrotainIncomplete', 'X'));
    });

    it('dispatches visit to the method named after the rule, unwrapping single-child arrays and undefined', () => {
        const BaseVisitor = createLazyBaseVisitor(() => new TurtleParser());

        class Visitor extends BaseVisitor {
            iri(children: unknown, param: unknown) {
                return { children, param };
            }
        }

        const visitor = new Visitor();
        const node = { name: 'iri', children: { a: 1 } } as any;

        expect(visitor.visit(node, 'p')).toEqual({ children: { a: 1 }, param: 'p' });
        expect(visitor.visit([node], 'q')).toEqual({ children: { a: 1 }, param: 'q' });
        expect(visitor.visit(undefined as any)).toBeUndefined();
    });

    it('lets a reader read the same quads as before', () => {
        const tokens = new TurtleLexer().tokenize('@prefix ex: <http://example.org/> .\nex:s ex:p ex:o , "x"@en .').tokens;
        const cst = new TurtleParser().parse(tokens);
        const quads = new TurtleReader().visit(cst);

        expect(quads.map((quad: any) => quad.object.value)).toEqual(['http://example.org/o', 'x']);
    });
});

describe('unescapeRdfString', () => {
    it.each([
        ['a\\tb', 'a\tb'],
        ['a\\nb', 'a\nb'],
        ['a\\rb', 'a\rb'],
        ['a\\bb', 'a\bb'],
        ['a\\fb', 'a\fb'],
        ['say \\"hi\\"', 'say "hi"'],
        ["it\\'s", "it's"],
        ['back\\\\slash', 'back\\slash'],
        ['\\u0031', '1'],
        ['\\u00e9t\\u00E9', 'été'],
        ['\\U0001F600', '😀'],
        ['\\U0010FFFF', '\u{10FFFF}'],
        ['\\\\u0031', '\\u0031'],
        ['no escapes', 'no escapes'],
        ['', '']
    ])('decodes %j to %j', (raw, expected) => {
        expect(unescapeRdfString(raw)).toBe(expected);
    });

    it.each([
        '\\UFFFFFFFF',
        '\\U00110000'
    ])('keeps %j, which names no code point, as it is', raw => {
        expect(unescapeRdfString(raw)).toBe(raw);
    });

    it('keeps a backslash before a character that starts no escape', () => {
        expect(unescapeRdfString('a\\qb')).toBe('a\\qb');
    });

    it('is exported from the package', async () => {
        const parsers = await import('./index.js');

        expect(parsers.unescapeRdfString).toBe(unescapeRdfString);
    });
});

describe('getLanguageTag', () => {
    it('reads a language tag without its leading @', () => {
        expect(getLanguageTag('@en-GB')).toBe('en-GB');
    });

    it('splits the base direction of RDF 1.2 off the language tag', () => {
        expect(getLanguageTag('@ar--rtl')).toEqual({ language: 'ar', direction: 'rtl' });
    });
});

describe('literals read from Turtle', () => {
    it('carry the base direction and a lower case language tag, as the store holds them', () => {
        const tokens = new TurtleLexer().tokenize('<http://example.org/s> <http://example.org/p> "a"@en-GB, "b"@ar--rtl .').tokens;
        const quads = new TurtleReader().visit(new TurtleParser().parse(tokens));
        const [first, second] = quads.map(quad => quad.object as any);

        expect([first.language, first.direction]).toEqual(['en-gb', '']);
        expect([second.language, second.direction]).toEqual(['ar', 'rtl']);
    });

    it('keep a numeric escape that names no code point instead of failing', () => {
        const tokens = new TurtleLexer().tokenize('<http://example.org/s> <http://example.org/p> "a\\UFFFFFFFFb" .').tokens;
        const quads = new TurtleReader().visit(new TurtleParser().parse(tokens));

        expect(quads[0].object.value).toBe('a\\UFFFFFFFFb');
    });
});
