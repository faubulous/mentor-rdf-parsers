import type { Quad, Quad_Object } from '@rdfjs/types';
import type { ManchesterCompletion } from './manchester-completion.js';
import type { ManchesterProblem } from './manchester-problem.js';
import type { ManchesterSyntaxToken } from './manchester-syntax-token.js';
import type { TextRange } from './text-range.js';

/**
 * A class expression or data range read from a Manchester text.
 */
export interface ReadClassExpression {
    /**
     * The term that stands for the expression: the IRI of a named class or datatype, or the blank
     * node the statements of a composite expression are about.
     */
    term: Quad_Object;

    /**
     * The part of the text the expression is written in.
     */
    range: TextRange;
}

/**
 * What reading a Manchester text yields: the expressions of the comma separated list it holds,
 * the statements about their blank nodes, the tokens of the text, its problems, and what may be
 * written at the caret.
 */
export interface ClassExpressionReadResult {
    /**
     * The expressions that read without problems, in the order they are written.
     */
    expressions: ReadClassExpression[];

    /**
     * The statements about the blank nodes of the expressions, each node's statements together,
     * its type first.
     */
    quads: Quad[];

    /**
     * The tokens of the text, in order.
     */
    tokens: ManchesterSyntaxToken[];

    /**
     * The problems of the text, in order.
     */
    problems: ManchesterProblem[];

    /**
     * What may be written at the caret, where a caret was given and the text reads up to it.
     */
    completion?: ManchesterCompletion;
}
