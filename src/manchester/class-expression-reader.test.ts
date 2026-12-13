import { describe, expect, it } from 'vitest';
import type { Quad, Term } from '@rdfjs/types';
import { ManchesterClassExpressionReader, type ClassExpressionReadOptions } from './class-expression-reader.js';
import type { ManchesterEntityKind } from './entity-kind.js';
import type { ManchesterEntityResolver, ManchesterNameResolution } from './entity-resolver.js';
import type { ManchesterName } from './manchester-name.js';

const EX = 'http://example.org/';
const OWL = 'http://www.w3.org/2002/07/owl#';
const RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const RDFS = 'http://www.w3.org/2000/01/rdf-schema#';
const XSD = 'http://www.w3.org/2001/XMLSchema#';

const PREFIXES: Record<string, string> = { ex: EX, owl: OWL, rdf: RDF, rdfs: RDFS, xsd: XSD };

/**
 * The entities of the tests: their IRIs by label, and their kinds.
 */
const ENTITIES: Record<string, { iri: string; kind?: ManchesterEntityKind }> = {
    'Pizza': { iri: `${EX}Pizza`, kind: 'class' },
    'Cheese': { iri: `${EX}Cheese`, kind: 'class' },
    'Tomato': { iri: `${EX}Tomato`, kind: 'class' },
    'has topping': { iri: `${EX}hasTopping`, kind: 'objectProperty' },
    'hasCalories': { iri: `${EX}hasCalories`, kind: 'dataProperty' },
    'Margherita': { iri: `${EX}margherita`, kind: 'individual' },
    'related': { iri: `${EX}related` },
    'integer': { iri: `${XSD}integer`, kind: 'datatype' }
};

/**
 * Resolves the names of the tests: prefixed names by the prefixes of the tests, other names by
 * the labels of the entities of the tests; `Twin` is ambiguous.
 */
class TestResolver implements ManchesterEntityResolver {
    resolve(name: ManchesterName): ManchesterNameResolution | undefined {
        if (name.form === 'prefixed') {
            const [prefix, local] = name.text.split(/:(.*)/);

            return PREFIXES[prefix] ? { iri: PREFIXES[prefix] + local } : undefined;
        }

        if (name.text === 'Twin') {
            return { ambiguous: [`${EX}Twin1`, `${EX}Twin2`] };
        }

        const entity = ENTITIES[name.text];

        return entity ? { iri: entity.iri } : undefined;
    }

    kindOf(iri: string): ManchesterEntityKind | undefined {
        return Object.values(ENTITIES).find(entity => entity.iri === iri)?.kind;
    }
}

/**
 * Write a term in a compact Turtle form for the assertions of the tests: IRIs by prefixed name,
 * blank nodes as `[ … ]` with their statements, and lists as `( … )`.
 * @param term The term.
 * @param quads The statements about the blank nodes.
 * @returns The text.
 */
function write(term: Term, quads: readonly Quad[]): string {
    if (term.termType === 'NamedNode') {
        const prefix = Object.entries(PREFIXES).find(([, namespace]) => term.value.startsWith(namespace));

        return prefix ? `${prefix[0]}:${term.value.slice(prefix[1].length)}` : `<${term.value}>`;
    }

    if (term.termType === 'Literal') {
        const datatype = term.language ? `@${term.language}` : term.datatype.value === `${XSD}string` ? '' : `^^${write(term.datatype, quads)}`;

        return `"${term.value}"${datatype}`;
    }

    const statements = quads.filter(quad => quad.subject.equals(term));

    if (statements.some(quad => quad.predicate.value === `${RDF}first`)) {
        return `(${listItems(term, quads).map(item => write(item, quads)).join(' ')})`;
    }

    return `[${statements.map(quad => `${quad.predicate.value === `${RDF}type` ? 'a' : write(quad.predicate, quads)} ${write(quad.object, quads)}`).join('; ')}]`;
}

/**
 * The items of a list.
 * @param head The head of the list.
 * @param quads The statements of the list.
 * @returns The items, in order.
 */
function listItems(head: Term, quads: readonly Quad[]): Term[] {
    const items: Term[] = [];
    let cell = head;

    while (cell.value !== `${RDF}nil`) {
        items.push(quads.find(quad => quad.subject.equals(cell) && quad.predicate.value === `${RDF}first`)!.object);
        cell = quads.find(quad => quad.subject.equals(cell) && quad.predicate.value === `${RDF}rest`)!.object;
    }

    return items;
}

/**
 * Read a text with the resolver of the tests.
 * @param text The text.
 * @param options The options.
 * @returns What the reader yields.
 */
function read(text: string, options?: ClassExpressionReadOptions) {
    return new ManchesterClassExpressionReader().read(text, new TestResolver(), options);
}

/**
 * Read a text without problems and write its expressions in the compact Turtle form.
 * @param text The text.
 * @param options The options.
 * @returns The expressions as written.
 */
function written(text: string, options?: ClassExpressionReadOptions): string[] {
    const result = read(text, options);

    expect(result.problems).toEqual([]);

    return result.expressions.map(expression => write(expression.term, result.quads));
}

/**
 * The messages of the problems of a text.
 * @param text The text.
 * @returns The messages.
 */
function problemsOf(text: string): string[] {
    return read(text).problems.map(problem => problem.message);
}

describe('ManchesterClassExpressionReader', () => {
    describe('names', () => {
        it('reads a comma separated list of named classes, by label, prefixed name and IRI', () => {
            expect(written(`Pizza, ex:Cheese, <${EX}Tomato>`)).toEqual(['ex:Pizza', 'ex:Cheese', 'ex:Tomato']);
        });

        it('reads quoted names with spaces and escapes', () => {
            expect(written(`'has topping' some 'Cheese'`)).toEqual(['[a owl:Restriction; owl:onProperty ex:hasTopping; owl:someValuesFrom ex:Cheese]']);
        });

        it('reads an empty text as no expressions', () => {
            expect(written('  ')).toEqual([]);
        });
    });

    describe('restrictions', () => {
        it('reads existential, universal and value restrictions', () => {
            expect(written(`'has topping' some Cheese, 'has topping' only Tomato, 'has topping' value Margherita`)).toEqual([
                '[a owl:Restriction; owl:onProperty ex:hasTopping; owl:someValuesFrom ex:Cheese]',
                '[a owl:Restriction; owl:onProperty ex:hasTopping; owl:allValuesFrom ex:Tomato]',
                '[a owl:Restriction; owl:onProperty ex:hasTopping; owl:hasValue ex:margherita]'
            ]);
        });

        it('reads a self restriction', () => {
            expect(written(`ex:knows Self`)).toEqual(['[a owl:Restriction; owl:onProperty ex:knows; owl:hasSelf "true"^^xsd:boolean]']);
        });

        it('reads unqualified and qualified cardinalities', () => {
            expect(written(`'has topping' min 2, 'has topping' max 3 Cheese, 'has topping' exactly 1 Tomato`)).toEqual([
                '[a owl:Restriction; owl:onProperty ex:hasTopping; owl:minCardinality "2"^^xsd:nonNegativeInteger]',
                '[a owl:Restriction; owl:onProperty ex:hasTopping; owl:maxQualifiedCardinality "3"^^xsd:nonNegativeInteger; owl:onClass ex:Cheese]',
                '[a owl:Restriction; owl:onProperty ex:hasTopping; owl:qualifiedCardinality "1"^^xsd:nonNegativeInteger; owl:onClass ex:Tomato]'
            ]);
        });

        it('qualifies a cardinality on a data property by a data range', () => {
            expect(written('hasCalories max 1 xsd:integer')).toEqual([
                '[a owl:Restriction; owl:onProperty ex:hasCalories; owl:maxQualifiedCardinality "1"^^xsd:nonNegativeInteger; owl:onDataRange xsd:integer]'
            ]);
        });

        it('reads an inverse property', () => {
            expect(written(`inverse 'has topping' some Pizza`)).toEqual([
                '[a owl:Restriction; owl:onProperty [owl:inverseOf ex:hasTopping]; owl:someValuesFrom ex:Pizza]'
            ]);
        });

        it('reads nested restrictions without parentheses', () => {
            expect(written(`'has topping' some 'has topping' some Cheese`)).toEqual([
                '[a owl:Restriction; owl:onProperty ex:hasTopping; owl:someValuesFrom [a owl:Restriction; owl:onProperty ex:hasTopping; owl:someValuesFrom ex:Cheese]]'
            ]);
        });

        it('tells a data restriction of a property of no known kind by its filler', () => {
            expect(written('related value 5, related some xsd:integer[>= 1]')).toEqual([
                '[a owl:Restriction; owl:onProperty ex:related; owl:hasValue "5"^^xsd:integer]',
                '[a owl:Restriction; owl:onProperty ex:related; owl:someValuesFrom [a rdfs:Datatype; owl:onDatatype xsd:integer; owl:withRestrictions ([xsd:minInclusive "1"^^xsd:integer])]]'
            ]);
        });
    });

    describe('boolean expressions', () => {
        it('binds not tighter than and, and and tighter than or', () => {
            expect(written('Pizza or not Cheese and Tomato')).toEqual([
                '[a owl:Class; owl:unionOf (ex:Pizza [a owl:Class; owl:intersectionOf ([a owl:Class; owl:complementOf ex:Cheese] ex:Tomato)])]'
            ]);
        });

        it('reads parentheses and that as and', () => {
            expect(written(`Pizza that 'has topping' some (Cheese or Tomato)`)).toEqual([
                '[a owl:Class; owl:intersectionOf (ex:Pizza [a owl:Restriction; owl:onProperty ex:hasTopping; owl:someValuesFrom [a owl:Class; owl:unionOf (ex:Cheese ex:Tomato)]])]'
            ]);
        });

        it('reads an enumeration of individuals', () => {
            expect(written('{Margherita, ex:other}')).toEqual(['[a owl:Class; owl:oneOf (ex:margherita ex:other)]']);
        });
    });

    describe('data ranges', () => {
        it('reads data ranges where they are expected', () => {
            expect(written('xsd:integer[>= 0, < 10], {1, "two"@en}, not integer, xsd:string or xsd:integer', { expect: 'dataRange' })).toEqual([
                '[a rdfs:Datatype; owl:onDatatype xsd:integer; owl:withRestrictions ([xsd:minInclusive "0"^^xsd:integer] [xsd:maxExclusive "10"^^xsd:integer])]',
                '[a rdfs:Datatype; owl:oneOf ("1"^^xsd:integer "two"@en)]',
                '[a rdfs:Datatype; owl:datatypeComplementOf xsd:integer]',
                '[a rdfs:Datatype; owl:unionOf (xsd:string xsd:integer)]'
            ]);
        });

        it('reads literals of each form', () => {
            expect(written('hasCalories value "1.5"^^xsd:decimal, hasCalories value 2.5f, hasCalories value -3, hasCalories value true')).toEqual([
                '[a owl:Restriction; owl:onProperty ex:hasCalories; owl:hasValue "1.5"^^xsd:decimal]',
                '[a owl:Restriction; owl:onProperty ex:hasCalories; owl:hasValue "2.5"^^xsd:float]',
                '[a owl:Restriction; owl:onProperty ex:hasCalories; owl:hasValue "-3"^^xsd:integer]',
                '[a owl:Restriction; owl:onProperty ex:hasCalories; owl:hasValue "true"^^xsd:boolean]'
            ]);
        });

        it('resolves the datatype keywords of the syntax', () => {
            expect(written('hasCalories some float', {})).toEqual([
                '[a owl:Restriction; owl:onProperty ex:hasCalories; owl:someValuesFrom xsd:float]'
            ]);
        });
    });

    describe('problems', () => {
        it('reports a syntax error and reads the other expressions of the list', () => {
            const result = read(`Pizza and, Cheese`);

            expect(result.problems.map(problem => [problem.message, problem.range])).toEqual([
                ['Expected a class expression, found \',\'', { start: 9, end: 10 }]
            ]);
            expect(result.expressions.map(expression => expression.term.value)).toEqual([`${EX}Cheese`]);
        });

        it('reports unknown and ambiguous names', () => {
            expect(problemsOf('Pasta, Twin')).toEqual([
                'Unknown name Pasta',
                `Twin is ambiguous: it names <${EX}Twin1>, <${EX}Twin2>`
            ]);
        });

        it('reports names of the wrong kind', () => {
            expect(problemsOf(`Pizza some Cheese, 'has topping'`)).toEqual([
                'Expected an object property or a data property, found a class Pizza',
                'Expected a class, found an object property \'has topping\''
            ]);
        });

        it('reports a data range where a class expression is expected, and a literal for an object property', () => {
            expect(problemsOf(`xsd:integer[> 0], 'has topping' value 5`)).toEqual([
                'Expected a class expression, found a data range',
                'Expected an individual, found a literal'
            ]);
        });

        it('reports a missing closing quote, a missing parenthesis and a trailing comma', () => {
            expect(problemsOf(`'has topping some Cheese`)).toEqual(['Expected \' at the end of the name']);
            expect(problemsOf('(Pizza or Cheese')).toEqual(['Expected \')\', found the end']);
            expect(problemsOf('Pizza,')).toEqual(['Expected an expression after \',\'']);
        });

        it('reports text the lexer does not recognise', () => {
            expect(read('Pizza § Cheese').problems[0]).toEqual({ message: 'Unexpected "§"', range: { start: 6, end: 7 } });
        });
    });

    describe('tokens', () => {
        it('tells keywords, entities with their IRIs, literals and punctuation', () => {
            const text = `('has topping' some Cheese)`;
            const tokens = read(text).tokens.map(token => [text.slice(token.range.start, token.range.end), token.kind, token.iri]);

            expect(tokens).toEqual([
                ['(', 'punctuation', undefined],
                ['\'has topping\'', 'entity', `${EX}hasTopping`],
                ['some', 'keyword', undefined],
                ['Cheese', 'entity', `${EX}Cheese`],
                [')', 'punctuation', undefined]
            ]);
        });

        it('does not take the start of a name for a keyword', () => {
            expect(read('something').tokens.map(token => token.kind)).toEqual(['entity']);
        });
    });

    describe('completion', () => {
        /**
         * The completion at the caret, marked by `|` in the text.
         * @param marked The text with the caret.
         * @returns The completion.
         */
        function completionAt(marked: string) {
            const caret = marked.indexOf('|');

            return read(marked.replace('|', ''), { caret }).completion;
        }

        it('offers classes, properties and the keywords that start an expression at the start', () => {
            const completion = completionAt('|');

            expect(completion?.expects).toEqual(expect.arrayContaining(['class', 'objectProperty', 'dataProperty']));
            expect(completion?.keywords).toEqual(expect.arrayContaining(['not', 'inverse']));
        });

        it('offers the quantifiers after a property, replacing the word being typed', () => {
            const completion = completionAt(`'has topping' so|`);

            expect(completion?.keywords).toEqual(expect.arrayContaining(['some', 'only', 'value', 'min', 'max', 'exactly', 'Self']));
            expect(completion?.range).toEqual({ start: 14, end: 16 });
        });

        it('offers classes and datatypes after a quantifier', () => {
            expect(completionAt(`'has topping' some |`)?.expects).toEqual(expect.arrayContaining(['class', 'datatype']));
        });

        it('offers individuals after value, and the connectives after an expression', () => {
            expect(completionAt(`'has topping' value |`)?.expects).toEqual(['individual']);
            expect(completionAt('Pizza |')?.keywords).toEqual(expect.arrayContaining(['and', 'or', 'that']));
        });

        it('offers an expression after a comma', () => {
            expect(completionAt('Pizza, |')?.expects).toEqual(expect.arrayContaining(['class']));
        });
    });
});
