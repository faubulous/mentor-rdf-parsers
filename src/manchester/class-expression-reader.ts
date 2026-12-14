import type { IToken, TokenType } from 'chevrotain';
import { RdfToken } from '../tokens.js';
import { ManchesterLexer } from './lexer.js';
import { ManchesterToken } from './tokens.js';
import { ClassExpressionParser } from './class-expression-parser.js';
import { ClassExpressionQuadBuilder } from './class-expression-quad-builder.js';
import type { ClassExpressionReadResult, ReadClassExpression } from './class-expression-read-result.js';
import type { ManchesterEntityResolver } from './entity-resolver.js';
import type { ManchesterProblem } from './manchester-problem.js';
import type { ManchesterSyntaxToken } from './manchester-syntax-token.js';

/**
 * The tokens that are literals, or parts of them.
 */
const LITERAL_TOKENS: ReadonlySet<TokenType> = new Set([
    RdfToken.STRING_LITERAL_QUOTE,
    RdfToken.LANGTAG,
    RdfToken.INTEGER,
    RdfToken.DECIMAL,
    ManchesterToken.FLOAT,
    ManchesterToken.TRUE,
    ManchesterToken.FALSE
]);

/**
 * The tokens that are names of entities.
 */
const NAME_TOKENS: ReadonlySet<TokenType> = new Set([
    RdfToken.IRIREF,
    RdfToken.PNAME_LN,
    RdfToken.PNAME_NS,
    ManchesterToken.SIMPLE_NAME,
    ManchesterToken.QUOTED_NAME
]);

/**
 * The tokens that are keywords: the words of the syntax and the comparison facets.
 */
const KEYWORD_TOKENS: ReadonlySet<TokenType> = new Set([
    ...Object.values(ManchesterToken).filter(type => (type as { isKeyword?: boolean }).isKeyword && !LITERAL_TOKENS.has(type)),
    RdfToken.LTE,
    RdfToken.LT,
    RdfToken.GTE,
    RdfToken.GT
]);

/**
 * Options of reading a Manchester text.
 */
export interface ClassExpressionReadOptions {
    /**
     * Whether the text holds class expressions or data ranges. Defaults to class expressions.
     */
    expect?: 'class' | 'dataRange';

    /**
     * The offset of the caret, where completions are asked for.
     */
    caret?: number;
}

/**
 * Reads a comma separated list of class expressions or data ranges in the OWL 2 Manchester syntax,
 * such as `Pizza, hasTopping some (Cheese or Tomato)`, into the RDF statements the OWL 2 mapping
 * to RDF graphs writes them as. The names of the text are resolved by a resolver, which also tells
 * the kinds of their entities. Reading goes on past an expression with problems, so all problems
 * of a text are reported; what may be written at the caret is told as well.
 * https://www.w3.org/TR/owl2-manchester-syntax/
 */
export class ManchesterClassExpressionReader {
    private readonly _lexer = new ManchesterLexer();

    /**
     * Read a text.
     * @param text The text.
     * @param resolver The resolver of its names.
     * @param options Whether class expressions or data ranges are read, and the caret.
     * @returns The expressions without problems, their statements, the tokens, the problems and
     * the completion at the caret.
     */
    read(text: string, resolver: ManchesterEntityResolver, options: ClassExpressionReadOptions = {}): ClassExpressionReadResult {
        const lexed = this._lexer.tokenize(text);
        const tokens = lexed.tokens;
        const expected = options.expect === 'dataRange' ? 'data' : 'class';
        const parser = new ClassExpressionParser(tokens, text.length, expected === 'class' ? ['class'] : ['datatype'], options.caret);
        const parsed = parser.parse();
        const builder = new ClassExpressionQuadBuilder(resolver, tokens.map(token => token.image));
        const expressions: ReadClassExpression[] = [];
        const quads = [];

        for (const { syntax, range } of parsed.expressions) {
            const built = builder.build(syntax, expected);

            if (built) {
                expressions.push({ term: built.term, range });
                quads.push(...built.quads);
            }
        }

        const lexerProblems: ManchesterProblem[] = lexed.errors.map(error => ({
            range: { start: error.offset, end: error.offset + error.length },
            message: `Unexpected ${JSON.stringify(text.substr(error.offset, error.length))}`
        }));

        const problems = [...lexerProblems, ...parsed.problems, ...builder.problems].sort((a, b) => a.range.start - b.range.start);

        return {
            expressions,
            quads,
            tokens: this._syntaxTokensOf(tokens, lexerProblems, builder.resolvedTokens),
            problems,
            completion: parsed.completion
        };
    }

    /**
     * The tokens of a text as they are highlighted, with the text the lexer does not recognise.
     * @param tokens The tokens of the lexer.
     * @param lexerProblems The problems of the lexer, at the text it does not recognise.
     * @param resolved The IRI each name token resolved to, by index.
     * @returns The tokens, in order.
     */
    private _syntaxTokensOf(tokens: IToken[], lexerProblems: ManchesterProblem[], resolved: ReadonlyMap<number, string>): ManchesterSyntaxToken[] {
        const syntaxTokens: ManchesterSyntaxToken[] = tokens.map((token, index) => {
            const range = { start: token.startOffset, end: token.endOffset + 1 };
            const kind = this._kindOf(token.tokenType);

            return kind === 'entity' && resolved.has(index) ? { range, kind, iri: resolved.get(index) } : { range, kind };
        });

        const unknown: ManchesterSyntaxToken[] = lexerProblems.map(problem => ({ range: problem.range, kind: 'unknown' }));

        return [...syntaxTokens, ...unknown].sort((a, b) => a.range.start - b.range.start);
    }

    /**
     * Tell how a token is highlighted.
     * @param type The type of the token.
     * @returns The kind of the token.
     */
    private _kindOf(type: TokenType): ManchesterSyntaxToken['kind'] {
        if (NAME_TOKENS.has(type)) {
            return 'entity';
        }

        if (LITERAL_TOKENS.has(type)) {
            return 'literal';
        }

        if (KEYWORD_TOKENS.has(type)) {
            return 'keyword';
        }

        return 'punctuation';
    }
}
