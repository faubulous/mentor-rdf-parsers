import type { TextRange } from './text-range.js';

/**
 * A token of a Manchester text, as it is highlighted.
 */
export interface ManchesterSyntaxToken {
    /**
     * The part of the text the token covers.
     */
    range: TextRange;

    /**
     * What the token is: a keyword such as `some` or a facet, the name of an entity, a literal,
     * punctuation, or text the lexer does not recognise.
     */
    kind: 'keyword' | 'entity' | 'literal' | 'punctuation' | 'unknown';

    /**
     * The IRI the name of an entity resolves to, where it resolves.
     */
    iri?: string;
}
