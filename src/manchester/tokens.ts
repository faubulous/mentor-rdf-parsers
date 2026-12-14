import { TokenType } from 'chevrotain';
import { createTokenWithMetadata, choice, optional, PN_CHARS_PATTERN, PN_CHARS_U_PATTERN, repeat, RdfToken, seq } from '../tokens.js';

/**
 * A simple name of the Manchester syntax: a name written like the local part of a prefixed name,
 * such as `Pizza` or `has-topping`, without a colon.
 */
const _SIMPLE_NAME = seq(
    choice(PN_CHARS_U_PATTERN, /\d/),
    optional(seq(repeat(choice(PN_CHARS_PATTERN, /\./)), PN_CHARS_PATTERN))
);

/**
 * A name written in single quotes, such as `'has topping'`, which may hold any character; a quote
 * or backslash in it is escaped with a backslash. The closing quote is optional, so a name that is
 * still being typed is one token; the reader reports the missing quote.
 */
const _QUOTED_NAME = /'(?:[^'\\\n\r]|\\.)*'?/;

/**
 * A floating point literal of the Manchester syntax, such as `1.5f`.
 */
const _FLOAT = /[+-]?(?:\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)[fF]/;

const SIMPLE_NAME = createTokenWithMetadata({ name: 'SIMPLE_NAME', pattern: _SIMPLE_NAME }, { isIri: true, isTerm: true });

/**
 * Create a keyword of the Manchester syntax, which is a simple name where it is only the start of
 * a longer name, such as `some` in `something`.
 * @param name The name of the token type.
 * @param keyword The keyword as it is written.
 * @returns The token type.
 */
function keyword(name: string, keyword: string): TokenType {
    return createTokenWithMetadata({ name, label: keyword, pattern: new RegExp(keyword), longer_alt: SIMPLE_NAME }, { isKeyword: true });
}

/**
 * The tokens of the Manchester syntax that the RDF syntaxes do not share.
 */
export const ManchesterToken = {
    SIMPLE_NAME,
    QUOTED_NAME: createTokenWithMetadata({ name: 'QUOTED_NAME', pattern: _QUOTED_NAME }, { isIri: true, isTerm: true }),
    FLOAT: createTokenWithMetadata({ name: 'FLOAT', pattern: _FLOAT }, { isLiteral: true, isTerm: true }),
    SOME: keyword('SOME', 'some'),
    ONLY: keyword('ONLY', 'only'),
    VALUE: keyword('VALUE', 'value'),
    MIN: keyword('MIN', 'min'),
    MAX: keyword('MAX', 'max'),
    EXACTLY: keyword('EXACTLY', 'exactly'),
    SELF: keyword('SELF', 'Self'),
    AND: keyword('AND', 'and'),
    THAT: keyword('THAT', 'that'),
    OR: keyword('OR', 'or'),
    NOT: keyword('NOT', 'not'),
    INVERSE: keyword('INVERSE', 'inverse'),
    LENGTH: keyword('LENGTH', 'length'),
    MIN_LENGTH: keyword('MIN_LENGTH', 'minLength'),
    MAX_LENGTH: keyword('MAX_LENGTH', 'maxLength'),
    PATTERN: keyword('PATTERN', 'pattern'),
    LANG_RANGE: keyword('LANG_RANGE', 'langRange'),
    TRUE: createTokenWithMetadata({ name: 'true', pattern: /true/, longer_alt: SIMPLE_NAME }, { isKeyword: true, isLiteral: true, isTerm: true }),
    FALSE: createTokenWithMetadata({ name: 'false', pattern: /false/, longer_alt: SIMPLE_NAME }, { isKeyword: true, isLiteral: true, isTerm: true })
};

/**
 * The tokens of the Manchester syntax, in the order the lexer tries them: comparisons before IRIs,
 * so that `<=` does not start an IRI; prefixed names before keywords, so that `some:x` is a
 * prefixed name; keywords before simple names, which they fall back to where the name goes on;
 * numbers before simple names, which may start with a digit.
 */
export const MANCHESTER_TOKENS: TokenType[] = [
    RdfToken.WS,
    RdfToken.COMMA,
    RdfToken.LPARENT,
    RdfToken.RPARENT,
    RdfToken.LCURLY,
    RdfToken.RCURLY,
    RdfToken.LBRACKET,
    RdfToken.RBRACKET,
    RdfToken.LTE,
    RdfToken.GTE,
    RdfToken.IRIREF,
    RdfToken.LT,
    RdfToken.GT,
    RdfToken.DCARET,
    RdfToken.LANGTAG,
    RdfToken.STRING_LITERAL_QUOTE,
    ManchesterToken.QUOTED_NAME,
    RdfToken.PNAME_LN,
    RdfToken.PNAME_NS,
    ManchesterToken.SOME,
    ManchesterToken.ONLY,
    ManchesterToken.VALUE,
    ManchesterToken.MIN_LENGTH,
    ManchesterToken.MAX_LENGTH,
    ManchesterToken.MIN,
    ManchesterToken.MAX,
    ManchesterToken.EXACTLY,
    ManchesterToken.SELF,
    ManchesterToken.AND,
    ManchesterToken.THAT,
    ManchesterToken.OR,
    ManchesterToken.NOT,
    ManchesterToken.INVERSE,
    ManchesterToken.LENGTH,
    ManchesterToken.PATTERN,
    ManchesterToken.LANG_RANGE,
    ManchesterToken.TRUE,
    ManchesterToken.FALSE,
    ManchesterToken.FLOAT,
    RdfToken.DECIMAL,
    RdfToken.INTEGER,
    ManchesterToken.SIMPLE_NAME
];
