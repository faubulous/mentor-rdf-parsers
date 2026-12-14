import type { ManchesterName } from './manchester-name.js';
import type { TextRange } from './text-range.js';

/**
 * A name in a class expression, with the index of its token.
 */
export interface NameSyntax {
    type: 'name';
    name: ManchesterName;
    token: number;
    range: TextRange;
}

/**
 * A literal in a class expression: its lexical form, and its language or the IRI or name of its
 * datatype.
 */
export interface LiteralSyntax {
    type: 'literal';
    lexical: string;
    language?: string;
    datatype?: string | NameSyntax;
    range: TextRange;
}

/**
 * A property expression: a named property, or the inverse of one.
 */
export interface PropertySyntax {
    name: NameSyntax;
    inverse: boolean;
    range: TextRange;
}

/**
 * A restriction on a property, such as `p some C` or `p min 2 C`.
 */
export interface RestrictionSyntax {
    type: 'restriction';
    property: PropertySyntax;
    quantifier: 'some' | 'only' | 'value' | 'Self' | 'min' | 'max' | 'exactly';
    cardinality?: string;
    filler?: ExpressionSyntax;
    range: TextRange;
}

/**
 * An intersection or union of expressions.
 */
export interface BooleanSyntax {
    type: 'and' | 'or';
    operands: ExpressionSyntax[];
    range: TextRange;
}

/**
 * The complement of an expression.
 */
export interface ComplementSyntax {
    type: 'not';
    operand: ExpressionSyntax;
    range: TextRange;
}

/**
 * An enumeration of individuals or literals, such as `{a, b}` or `{1, 2}`.
 */
export interface OneOfSyntax {
    type: 'oneOf';
    items: (NameSyntax | LiteralSyntax)[];
    range: TextRange;
}

/**
 * A datatype restricted by facets, such as `xsd:integer[>= 0, < 10]`.
 */
export interface FacetRestrictionSyntax {
    type: 'facets';
    datatype: NameSyntax;
    facets: { facet: string; value: LiteralSyntax }[];
    range: TextRange;
}

/**
 * A class expression or data range as it is written, before its names are resolved.
 */
export type ExpressionSyntax =
    | NameSyntax
    | LiteralSyntax
    | RestrictionSyntax
    | BooleanSyntax
    | ComplementSyntax
    | OneOfSyntax
    | FacetRestrictionSyntax;
