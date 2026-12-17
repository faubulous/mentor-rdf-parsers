import type { DirectionalLanguage } from '@rdfjs/types';
import type { CstNode, CstParser, IToken } from 'chevrotain';

type CstLikeContext = {
    [key: string]: unknown;
    children?: CstLikeContext;
};

/**
 * Extract children from a CstNode or return the context as-is.
 */
export function getCstChildren<T extends CstLikeContext>(ctx: T): T {
    return ctx.children ? (ctx.children as T) : ctx;
}

/**
 * Find the first token in a CST context.
 */
export function findFirstTokenInCst(ctx: CstLikeContext): IToken | undefined {
    const context = getCstChildren(ctx);

    for (const key in context) {
        if (key === 'children') continue;

        const value = context[key];
        if (Array.isArray(value) && value.length > 0) {
            const first = value[0] as CstLikeContext | IToken;

            if (typeof (first as IToken).startOffset === 'number') {
                return first as IToken;
            }

            if (typeof first === 'object' && first !== null) {
                const token = findFirstTokenInCst(first as CstLikeContext);
                if (token) return token;
            }
        }
    }

    return undefined;
}

/**
 * An entry of {@link getOrderedCstChildren}: a child CST node or token together
 * with the name of the children array it came from and its source start offset.
 */
export interface OrderedCstChild {
    key: string;
    node: CstLikeContext | IToken;
    offset: number;
}

/**
 * Flattens the name-keyed children of a CST node into a single array ordered
 * by source start offset. Chevrotain groups CST children by rule/token name,
 * which loses the interleaving of siblings of different kinds; this restores
 * the original source order.
 *
 * @param ctx The CST context whose children to flatten.
 * @param keys Optional set of child keys to include. All keys are included when omitted.
 * @returns The selected children sorted by start offset.
 */
export function getOrderedCstChildren(ctx: CstLikeContext, keys?: Iterable<string>): OrderedCstChild[] {
    const context = getCstChildren(ctx);
    const selected = keys ? new Set([...keys]) : undefined;
    const result: OrderedCstChild[] = [];

    for (const key in context) {
        if (key === 'children') continue;
        if (selected && !selected.has(key)) continue;

        const value = context[key];
        if (!Array.isArray(value)) continue;

        for (const child of value) {
            if (child === null || typeof child !== 'object') continue;

            let offset: number | undefined;
            if (typeof (child as IToken).startOffset === 'number') {
                offset = (child as IToken).startOffset;
            } else {
                offset = findFirstTokenInCst(child as CstLikeContext)?.startOffset;
            }

            if (offset !== undefined) {
                result.push({ key, node: child as CstLikeContext | IToken, offset });
            }
        }
    }

    return result.sort((a, b) => a.offset - b.offset);
}

/**
 * Find the string token in a string context.
 */
export function findStringTokenInCst(ctx: CstLikeContext): IToken | undefined {
    const context = getCstChildren(ctx) as Record<string, IToken[] | unknown>;

    if (context.STRING_LITERAL_QUOTE) return (context.STRING_LITERAL_QUOTE as IToken[])[0];
    if (context.STRING_LITERAL_SINGLE_QUOTE) return (context.STRING_LITERAL_SINGLE_QUOTE as IToken[])[0];
    if (context.STRING_LITERAL_LONG_QUOTE) return (context.STRING_LITERAL_LONG_QUOTE as IToken[])[0];
    if (context.STRING_LITERAL_LONG_SINGLE_QUOTE) return (context.STRING_LITERAL_LONG_SINGLE_QUOTE as IToken[])[0];

    return undefined;
}

/**
 * The unicode escape sequences an IRI reference may contain.
 */
const IRI_UNICODE_ESCAPE = /\\u([0-9A-Fa-f]{4})|\\U([0-9A-Fa-f]{8})/g;

/**
 * Decode the unicode escape sequences (`\uXXXX`, `\UXXXXXXXX`) of the text of an IRI reference.
 * @param value The text between the angle brackets.
 * @returns The text with the escapes decoded.
 */
export function unescapeIriReference(value: string): string {
    if (!value.includes('\\')) {
        return value;
    }

    return value.replace(IRI_UNICODE_ESCAPE, (_, u4, u8) => String.fromCodePoint(parseInt(u4 ?? u8, 16)));
}

/**
 * The highest Unicode code point.
 */
const MAX_CODE_POINT = 0x10FFFF;

/**
 * Decode the escape sequences of the text of an RDF string literal: the string escapes (`\t`,
 * `\n`, `\"`, ...) and the numeric escapes (`\uXXXX`, `\UXXXXXXXX`). An escape that names no
 * Unicode code point, such as `\UFFFFFFFF`, or that is not an RDF escape is kept as it is.
 * @param raw The text between the quotes of a string literal.
 * @returns The lexical form with its escapes decoded.
 */
export function unescapeRdfString(raw: string): string {
    return raw.replace(/\\u([0-9A-Fa-f]{4})|\\U([0-9A-Fa-f]{8})|\\(.)/g, (match, u4, u8, ch) => {
        const hexDigits: string | undefined = u4 ?? u8;

        if (hexDigits) {
            const codePoint = parseInt(hexDigits, 16);

            return codePoint <= MAX_CODE_POINT ? String.fromCodePoint(codePoint) : match;
        }

        switch (ch) {
            case 't': return '\t';
            case 'n': return '\n';
            case 'r': return '\r';
            case 'b': return '\b';
            case 'f': return '\f';
            case '"': return '"';
            case "'": return "'";
            case '\\': return '\\';
            default: return match;
        }
    });
}

/**
 * Read the language tag of a literal from its token, splitting off the base direction of
 * RDF 1.2 (`@en--ltr`) so that the data factory creates a directional language string.
 * @param image The image of the LANGTAG token, with its leading `@`.
 * @returns The language tag, or the language tag with its direction.
 */
export function getLanguageTag(image: string): string | DirectionalLanguage {
    const tag = image.startsWith('@') ? image.slice(1) : image;
    const separator = tag.indexOf('--');

    if (separator < 0) {
        return tag;
    }

    return { language: tag.slice(0, separator), direction: tag.slice(separator + 2) as 'ltr' | 'rtl' };
}

/**
 * The constructor of a syntax tree visitor's base class, as returned by
 * `CstParser.getBaseCstVisitorConstructor()`.
 */
export type BaseVisitorConstructor = new () => {
    visit(cstNode: CstNode | CstNode[], param?: unknown): any;
    validateVisitor(): void;
};

/**
 * Creates the base class of a syntax tree reader without building the parser
 * when the module is loaded. chevrotain's base visitor needs the parser only to
 * validate a visitor against the grammar's rules, and building a parser runs
 * the grammar's self-analysis, which is costly: every application importing the
 * package paid for all readers on load. The parser is now built when the first
 * reader validates itself, i.e. when the first reader is constructed.
 * @param createParser Builds the parser whose rules the readers visit.
 * @returns The base class; `visit` behaves exactly like chevrotain's.
 */
export function createLazyBaseVisitor(createParser: () => CstParser): BaseVisitorConstructor {
    let base: BaseVisitorConstructor | undefined;

    const getBase = (): BaseVisitorConstructor => {
        base ??= createParser().getBaseCstVisitorConstructor() as BaseVisitorConstructor;

        return base;
    };

    return class LazyBaseVisitor {
        /**
         * Visits a syntax tree node by calling the method named after its rule;
         * the same dispatch as chevrotain's base visitor.
         */
        visit(cstNode: CstNode | CstNode[], param?: unknown): any {
            // A node's children never contain empty arrays, so a single child is passed as an array of one.
            const node = Array.isArray(cstNode) ? cstNode[0] : cstNode;

            if (node === undefined) {
                return undefined;
            }

            return (this as any)[node.name](node.children, param);
        }

        /**
         * Checks that the visitor has a method for every rule of the grammar.
         * @throws An error listing the missing methods, as chevrotain's base visitor does.
         */
        validateVisitor(): void {
            getBase().prototype.validateVisitor.call(this);
        }
    };
}
