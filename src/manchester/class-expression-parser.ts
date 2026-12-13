import type { IToken, TokenType } from 'chevrotain';
import { RdfToken } from '../tokens.js';
import { unescapeIriReference, unescapeRdfString } from '../reader-helpers.js';
import { ManchesterToken } from './tokens.js';
import { ManchesterVocabulary } from './vocabulary.js';
import type { ManchesterEntityKind } from './entity-kind.js';
import type { ManchesterCompletion } from './manchester-completion.js';
import type { ManchesterProblem } from './manchester-problem.js';
import type { TextRange } from './text-range.js';
import type { ExpressionSyntax, LiteralSyntax, NameSyntax, OneOfSyntax, PropertySyntax, RestrictionSyntax } from './class-expression-syntax.js';

const LOCAL_NAME_ESCAPE = /\\([_~.\-!$&'()*+,;=/?#@%])/g;

const QUOTED_NAME_ESCAPE = /\\(.)/g;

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
 * The tokens that start a literal.
 */
const LITERAL_TOKENS: readonly TokenType[] = [
    RdfToken.STRING_LITERAL_QUOTE,
    ManchesterToken.FLOAT,
    RdfToken.DECIMAL,
    RdfToken.INTEGER,
    ManchesterToken.TRUE,
    ManchesterToken.FALSE
];

/**
 * The tokens that quantify a restriction, by the quantifier they stand for.
 */
const QUANTIFIER_TOKENS: ReadonlyMap<TokenType, RestrictionSyntax['quantifier']> = new Map([
    [ManchesterToken.SOME, 'some'],
    [ManchesterToken.ONLY, 'only'],
    [ManchesterToken.VALUE, 'value'],
    [ManchesterToken.SELF, 'Self'],
    [ManchesterToken.MIN, 'min'],
    [ManchesterToken.MAX, 'max'],
    [ManchesterToken.EXACTLY, 'exactly']
]);

/**
 * The tokens that name a facet of a datatype restriction.
 */
const FACET_TOKENS: readonly TokenType[] = [
    ManchesterToken.LENGTH,
    ManchesterToken.MIN_LENGTH,
    ManchesterToken.MAX_LENGTH,
    ManchesterToken.PATTERN,
    ManchesterToken.LANG_RANGE,
    RdfToken.LTE,
    RdfToken.LT,
    RdfToken.GTE,
    RdfToken.GT
];

/**
 * The tokens that open and close a group, which a skip to the next expression of a list steps over.
 */
const OPENING_TOKENS: ReadonlySet<TokenType> = new Set([RdfToken.LPARENT, RdfToken.LCURLY, RdfToken.LBRACKET]);

const CLOSING_TOKENS: ReadonlySet<TokenType> = new Set([RdfToken.RPARENT, RdfToken.RCURLY, RdfToken.RBRACKET]);

/**
 * The kinds of entities a property expression may name.
 */
const PROPERTY_KINDS: readonly ManchesterEntityKind[] = ['objectProperty', 'dataProperty'];

/**
 * The kinds of entities the filler of a restriction may name.
 */
const FILLER_KINDS: readonly ManchesterEntityKind[] = ['class', 'datatype'];

/**
 * A syntax error, which stops reading the expression it is in.
 */
class SyntaxError {
    constructor(readonly message: string, readonly range: TextRange) {
    }
}

/**
 * What parsing the tokens of a Manchester text yields.
 */
export interface ClassExpressionParseResult {
    /**
     * The expressions that parsed, with the part of the text each is written in.
     */
    expressions: { syntax: ExpressionSyntax; range: TextRange }[];

    /**
     * The syntax errors, one for each expression that did not parse.
     */
    problems: ManchesterProblem[];

    /**
     * What may be written at the caret.
     */
    completion?: ManchesterCompletion;
}

/**
 * Parses the tokens of a Manchester text into the syntax of the comma separated class expressions
 * or data ranges it holds, by recursive descent. A syntax error stops the expression it is in;
 * parsing goes on with the next expression of the list. Every check for a token at the caret is
 * recorded, which tells what may be written there.
 */
export class ClassExpressionParser {
    private _index = 0;

    private readonly _completionIndex: number | undefined;

    private readonly _completionRange: TextRange | undefined;

    private readonly _expectedKinds = new Set<ManchesterEntityKind>();

    private readonly _expectedKeywords = new Set<string>();

    /**
     * @param _tokens The tokens of the text, without whitespace.
     * @param _textLength The length of the text.
     * @param _atomicKinds The kinds of entities an expression of the list may name: classes, or
     * datatypes where the list holds data ranges.
     * @param caret The offset of the caret, where completions are asked for.
     */
    constructor(
        private readonly _tokens: IToken[],
        private readonly _textLength: number,
        private readonly _atomicKinds: readonly ManchesterEntityKind[],
        caret?: number
    ) {
        if (caret !== undefined) {
            const typed = this._tokens.findIndex(token => token.startOffset < caret && caret <= token.endOffset + 1 && this._isWord(token));

            if (typed >= 0) {
                this._completionIndex = typed;
                this._completionRange = this._rangeOf(this._tokens[typed]);
            } else {
                const next = this._tokens.findIndex(token => token.startOffset >= caret);

                this._completionIndex = next >= 0 ? next : this._tokens.length;
                this._completionRange = { start: caret, end: caret };
            }
        }
    }

    /**
     * Parse the tokens.
     * @returns The expressions, the problems and the completion.
     */
    parse(): ClassExpressionParseResult {
        const expressions: ClassExpressionParseResult['expressions'] = [];
        const problems: ManchesterProblem[] = [];

        while (this._index < this._tokens.length) {
            const start = this._index;

            try {
                const syntax = this._description(this._atomicKinds);

                if (!this._atEnd() && !this._is(0, RdfToken.COMMA)) {
                    throw this._error(`Expected ',', 'and', 'or' or the end, found ${this._found()}`);
                }

                expressions.push({ syntax, range: syntax.range });
            } catch (error) {
                if (!(error instanceof SyntaxError)) {
                    throw error;
                }

                problems.push({ message: error.message, range: error.range });

                this._skipToNextExpression(start);
            }

            if (this._is(0, RdfToken.COMMA)) {
                this._index++;

                if (this._atEnd()) {
                    problems.push({ message: 'Expected an expression after \',\'', range: this._rangeAtEnd() });
                }
            }
        }

        if (this._completionIndex === this._tokens.length && this._endsWithoutExpression()) {
            this._startsPrimary(0, this._atomicKinds);
        }

        return { expressions, problems, completion: this._completion() };
    }

    /**
     * Parse a union, `A or B`, or what it consists of.
     * @param atomicKinds The kinds of entities a name in it may stand for.
     * @returns The syntax.
     */
    private _description(atomicKinds: readonly ManchesterEntityKind[]): ExpressionSyntax {
        const operands = [this._conjunction(atomicKinds)];

        while (this._is(0, ManchesterToken.OR)) {
            this._index++;
            operands.push(this._conjunction(atomicKinds));
        }

        return operands.length === 1 ? operands[0] : { type: 'or', operands, range: this._spanOf(operands) };
    }

    /**
     * Parse an intersection, `A and B` or `A that B`, or what it consists of.
     * @param atomicKinds The kinds of entities a name in it may stand for.
     * @returns The syntax.
     */
    private _conjunction(atomicKinds: readonly ManchesterEntityKind[]): ExpressionSyntax {
        const operands = [this._primary(atomicKinds)];

        while (this._is(0, ManchesterToken.AND) || this._is(0, ManchesterToken.THAT)) {
            this._index++;
            operands.push(this._primary(atomicKinds));
        }

        return operands.length === 1 ? operands[0] : { type: 'and', operands, range: this._spanOf(operands) };
    }

    /**
     * Parse a complement, `not A`, a restriction, or an atomic expression.
     * @param atomicKinds The kinds of entities a name in it may stand for.
     * @returns The syntax.
     */
    private _primary(atomicKinds: readonly ManchesterEntityKind[]): ExpressionSyntax {
        if (this._is(0, ManchesterToken.NOT)) {
            const start = this._tokens[this._index++].startOffset;
            const operand = this._primary(atomicKinds);

            return { type: 'not', operand, range: { start, end: operand.range.end } };
        }

        if (this._is(0, ManchesterToken.INVERSE)) {
            return this._restriction(this._property());
        }

        if (this._isName(0, [...atomicKinds, ...PROPERTY_KINDS])) {
            if (this._isQuantifier(1)) {
                return this._restriction(this._property());
            }

            const name = this._name();

            return this._is(0, RdfToken.LBRACKET) ? this._facets(name) : name;
        }

        if (this._is(0, RdfToken.LPARENT)) {
            return this._parenthesized(atomicKinds);
        }

        if (this._is(0, RdfToken.LCURLY)) {
            return this._oneOf();
        }

        throw this._error(`Expected a class expression, found ${this._found()}`);
    }

    /**
     * Parse an expression in parentheses.
     * @param atomicKinds The kinds of entities a name in it may stand for.
     * @returns The syntax of the expression, which spans the parentheses.
     */
    private _parenthesized(atomicKinds: readonly ManchesterEntityKind[]): ExpressionSyntax {
        const start = this._tokens[this._index++].startOffset;
        const syntax = this._description(atomicKinds);
        const end = this._consume(RdfToken.RPARENT, `Expected ')', found ${this._found()}`);

        return { ...syntax, range: { start, end: end.endOffset + 1 } };
    }

    /**
     * Parse a property expression: a property, or `inverse` and an object property.
     * @returns The syntax.
     */
    private _property(): PropertySyntax {
        if (this._is(0, ManchesterToken.INVERSE)) {
            const start = this._tokens[this._index++].startOffset;
            const name = this._expectName(['objectProperty'], 'an object property');

            return { name, inverse: true, range: { start, end: name.range.end } };
        }

        const name = this._expectName(PROPERTY_KINDS, 'a property');

        return { name, inverse: false, range: name.range };
    }

    /**
     * Parse the rest of a restriction after its property expression.
     * @param property The property expression.
     * @returns The syntax.
     */
    private _restriction(property: PropertySyntax): RestrictionSyntax {
        const quantifier = this._quantifierAt(0);
        const start = property.range.start;

        if (!quantifier) {
            throw this._error(`Expected 'some', 'only', 'value', 'min', 'max', 'exactly' or 'Self', found ${this._found()}`);
        }

        const keyword = this._tokens[this._index++];
        const range = { start, end: keyword.endOffset + 1 };

        switch (quantifier) {
            case 'some':
            case 'only': {
                const filler = this._primary(FILLER_KINDS);

                return { type: 'restriction', property, quantifier, filler, range: { start, end: filler.range.end } };
            }
            case 'value': {
                const filler = this._individualOrLiteral();

                return { type: 'restriction', property, quantifier, filler, range: { start, end: filler.range.end } };
            }
            case 'Self':
                return { type: 'restriction', property, quantifier, range };
            default:
                return this._cardinality(property, quantifier, start);
        }
    }

    /**
     * Parse the rest of a cardinality restriction after its keyword: the number and the optional
     * filler.
     * @param property The property expression.
     * @param quantifier The keyword.
     * @param start The offset the restriction starts at.
     * @returns The syntax.
     */
    private _cardinality(property: PropertySyntax, quantifier: RestrictionSyntax['quantifier'], start: number): RestrictionSyntax {
        const number = this._consume(RdfToken.INTEGER, `Expected a number, found ${this._found()}`);

        if (/^[+-]/.test(number.image)) {
            throw new SyntaxError('Expected a number without a sign', this._rangeOf(number));
        }

        const range = { start, end: number.endOffset + 1 };

        if (!this._startsPrimary(0, FILLER_KINDS)) {
            return { type: 'restriction', property, quantifier, cardinality: number.image, range };
        }

        const filler = this._primary(FILLER_KINDS);

        return { type: 'restriction', property, quantifier, cardinality: number.image, filler, range: { start, end: filler.range.end } };
    }

    /**
     * Parse an enumeration of individuals or literals, `{a, b}`.
     * @returns The syntax.
     */
    private _oneOf(): OneOfSyntax {
        const start = this._tokens[this._index++].startOffset;
        const items: OneOfSyntax['items'] = [this._individualOrLiteral()];

        while (this._is(0, RdfToken.COMMA)) {
            this._index++;
            items.push(this._individualOrLiteral());
        }

        const end = this._consume(RdfToken.RCURLY, `Expected ',' or '}', found ${this._found()}`);

        return { type: 'oneOf', items, range: { start, end: end.endOffset + 1 } };
    }

    /**
     * Parse a datatype restricted by facets, after the name of its datatype.
     * @param datatype The name of the datatype.
     * @returns The syntax.
     */
    private _facets(datatype: NameSyntax): ExpressionSyntax {
        this._index++;

        const facets = [this._facet()];

        while (this._is(0, RdfToken.COMMA)) {
            this._index++;
            facets.push(this._facet());
        }

        const end = this._consume(RdfToken.RBRACKET, `Expected ',' or ']', found ${this._found()}`);

        return { type: 'facets', datatype, facets, range: { start: datatype.range.start, end: end.endOffset + 1 } };
    }

    /**
     * Parse a facet of a datatype restriction and its value, such as `>= 0`.
     * @returns The facet as it is written, and its value.
     */
    private _facet(): { facet: string; value: LiteralSyntax } {
        const facet = FACET_TOKENS.find(type => this._is(0, type));

        if (!facet) {
            throw this._error(`Expected a facet such as '>=' or 'length', found ${this._found()}`);
        }

        const image = this._tokens[this._index++].image;

        if (!this._startsLiteral(0)) {
            throw this._error(`Expected a literal, found ${this._found()}`);
        }

        return { facet: image, value: this._literal() };
    }

    /**
     * Parse an individual or a literal, as the value of a restriction or an item of an enumeration.
     * @returns The syntax.
     */
    private _individualOrLiteral(): NameSyntax | LiteralSyntax {
        if (this._startsLiteral(0)) {
            return this._literal();
        }

        return this._expectName(['individual'], 'an individual or a literal');
    }

    /**
     * Parse a literal: a string with an optional language or datatype, a number, or a boolean.
     * @returns The syntax.
     */
    private _literal(): LiteralSyntax {
        const token = this._tokens[this._index++];
        const range = this._rangeOf(token);

        switch (token.tokenType) {
            case RdfToken.STRING_LITERAL_QUOTE:
                return this._stringLiteral(token);
            case ManchesterToken.FLOAT:
                return { type: 'literal', lexical: token.image.slice(0, -1), datatype: ManchesterVocabulary.xsdFloat, range };
            case RdfToken.DECIMAL:
                return { type: 'literal', lexical: token.image, datatype: ManchesterVocabulary.xsdDecimal, range };
            case RdfToken.INTEGER:
                return { type: 'literal', lexical: token.image, datatype: ManchesterVocabulary.xsdInteger, range };
            default:
                return { type: 'literal', lexical: token.image, datatype: ManchesterVocabulary.xsdBoolean, range };
        }
    }

    /**
     * Parse the rest of a string literal after its string: its language or datatype.
     * @param token The token of the string.
     * @returns The syntax.
     */
    private _stringLiteral(token: IToken): LiteralSyntax {
        const lexical = unescapeRdfString(token.image.slice(1, -1));
        const start = token.startOffset;

        if (this._is(0, RdfToken.LANGTAG)) {
            const tag = this._tokens[this._index++];

            return { type: 'literal', lexical, language: tag.image, range: { start, end: tag.endOffset + 1 } };
        }

        if (this._is(0, RdfToken.DCARET)) {
            this._index++;

            const datatype = this._expectName(['datatype'], 'a datatype');

            return { type: 'literal', lexical, datatype, range: { start, end: datatype.range.end } };
        }

        return { type: 'literal', lexical, range: this._rangeOf(token) };
    }

    /**
     * Parse a name, which has to be there.
     * @param kinds The kinds of entities it may stand for.
     * @param description What is expected, for the error where no name is there.
     * @returns The syntax.
     */
    private _expectName(kinds: readonly ManchesterEntityKind[], description: string): NameSyntax {
        if (!this._isName(0, kinds)) {
            throw this._error(`Expected ${description}, found ${this._found()}`);
        }

        return this._name();
    }

    /**
     * Parse the name at the current token.
     * @returns The syntax.
     */
    private _name(): NameSyntax {
        const index = this._index++;
        const token = this._tokens[index];
        const range = this._rangeOf(token);

        switch (token.tokenType) {
            case RdfToken.IRIREF:
                return { type: 'name', name: { form: 'iri', text: unescapeIriReference(token.image.slice(1, -1)) }, token: index, range };
            case ManchesterToken.QUOTED_NAME:
                return { type: 'name', name: { form: 'quoted', text: this._unquote(token) }, token: index, range };
            case ManchesterToken.SIMPLE_NAME:
                return { type: 'name', name: { form: 'simple', text: token.image }, token: index, range };
            default:
                return { type: 'name', name: { form: 'prefixed', text: token.image.replace(LOCAL_NAME_ESCAPE, '$1') }, token: index, range };
        }
    }

    /**
     * The text of a quoted name, without its quotes and with its escapes resolved.
     * @param token The token of the name.
     * @returns The text.
     */
    private _unquote(token: IToken): string {
        const image = token.image;
        const closed = image.length > 1 && image.endsWith('\'') && !/(^|[^\\])(\\\\)*\\'$/.test(image);

        if (!closed) {
            throw new SyntaxError('Expected \' at the end of the name', this._rangeOf(token));
        }

        return image.slice(1, -1).replace(QUOTED_NAME_ESCAPE, '$1');
    }

    /**
     * Whether a primary expression starts at a token: a keyword that starts one, a bracket or a name.
     * @param offset The offset of the token from the current one.
     * @param atomicKinds The kinds of entities a name there may stand for.
     * @returns Whether one starts there.
     */
    private _startsPrimary(offset: number, atomicKinds: readonly ManchesterEntityKind[]): boolean {
        const keyword = this._is(offset, ManchesterToken.NOT) || this._is(offset, ManchesterToken.INVERSE);
        const bracket = this._is(offset, RdfToken.LPARENT) || this._is(offset, RdfToken.LCURLY);

        return this._isName(offset, [...atomicKinds, ...PROPERTY_KINDS]) || keyword || bracket;
    }

    /**
     * Whether a literal starts at a token.
     * @param offset The offset of the token from the current one.
     * @returns Whether one starts there.
     */
    private _startsLiteral(offset: number): boolean {
        return LITERAL_TOKENS.some(type => this._is(offset, type));
    }

    /**
     * The quantifier of a restriction a token stands for.
     * @param offset The offset of the token from the current one.
     * @returns The quantifier, or `undefined` where the token is none.
     */
    private _quantifierAt(offset: number): RestrictionSyntax['quantifier'] | undefined {
        for (const [type, quantifier] of QUANTIFIER_TOKENS) {
            if (this._is(offset, type)) {
                return quantifier;
            }
        }

        return undefined;
    }

    /**
     * Whether a token is the quantifier of a restriction.
     * @param offset The offset of the token from the current one.
     * @returns Whether it is one.
     */
    private _isQuantifier(offset: number): boolean {
        return this._quantifierAt(offset) !== undefined;
    }

    /**
     * Whether a token is of a type, recording the keyword it stands for where it is at the caret.
     * @param offset The offset of the token from the current one.
     * @param type The type.
     * @returns Whether it is of the type.
     */
    private _is(offset: number, type: TokenType): boolean {
        const index = this._index + offset;

        if (index === this._completionIndex && (type as { isKeyword?: boolean }).isKeyword) {
            this._expectedKeywords.add(type.LABEL ?? type.name);
        }

        return this._tokens[index]?.tokenType === type;
    }

    /**
     * Whether a token is a name, recording the kinds of entities it may stand for where it is at the
     * caret.
     * @param offset The offset of the token from the current one.
     * @param kinds The kinds.
     * @returns Whether it is a name.
     */
    private _isName(offset: number, kinds: readonly ManchesterEntityKind[]): boolean {
        const index = this._index + offset;

        if (index === this._completionIndex) {
            kinds.forEach(kind => this._expectedKinds.add(kind));
        }

        const token = this._tokens[index];

        return token !== undefined && NAME_TOKENS.has(token.tokenType);
    }

    /**
     * Whether a token is a word that may be typed at the caret: a name or a keyword.
     * @param token The token.
     * @returns Whether it is one.
     */
    private _isWord(token: IToken): boolean {
        return NAME_TOKENS.has(token.tokenType) || (token.tokenType as { isKeyword?: boolean }).isKeyword === true;
    }

    /**
     * Consume a token of a type, which has to be there.
     * @param type The type.
     * @param message The error where it is not there.
     * @returns The token.
     */
    private _consume(type: TokenType, message: string): IToken {
        if (!this._is(0, type)) {
            throw this._error(message);
        }

        return this._tokens[this._index++];
    }

    /**
     * Skip the tokens of an expression that has an error, up to the comma that ends it.
     * @param start The index of its first token.
     */
    private _skipToNextExpression(start: number): void {
        let depth = 0;

        for (let index = start; index < this._tokens.length; index++) {
            const type = this._tokens[index].tokenType;

            if (OPENING_TOKENS.has(type)) {
                depth++;
            } else if (CLOSING_TOKENS.has(type)) {
                depth = Math.max(0, depth - 1);
            } else if (type === RdfToken.COMMA && depth === 0 && index >= this._index) {
                this._index = index;

                return;
            }
        }

        this._index = this._tokens.length;
    }

    /**
     * Whether the text ends where an expression has to start: it is empty, or ends with a comma.
     * @returns Whether it does.
     */
    private _endsWithoutExpression(): boolean {
        return this._tokens.length === 0 || this._tokens[this._tokens.length - 1].tokenType === RdfToken.COMMA;
    }

    /**
     * Whether all tokens are read.
     * @returns Whether they are.
     */
    private _atEnd(): boolean {
        return this._index >= this._tokens.length;
    }

    /**
     * Describe the current token for an error.
     * @returns The description.
     */
    private _found(): string {
        return this._atEnd() ? 'the end' : `'${this._tokens[this._index].image}'`;
    }

    /**
     * Create the error at the current token.
     * @param message The message.
     * @returns The error.
     */
    private _error(message: string): SyntaxError {
        return new SyntaxError(message, this._atEnd() ? this._rangeAtEnd() : this._rangeOf(this._tokens[this._index]));
    }

    /**
     * The range of a token.
     * @param token The token.
     * @returns The range.
     */
    private _rangeOf(token: IToken): TextRange {
        return { start: token.startOffset, end: token.endOffset + 1 };
    }

    /**
     * The empty range at the end of the text.
     * @returns The range.
     */
    private _rangeAtEnd(): TextRange {
        return { start: this._textLength, end: this._textLength };
    }

    /**
     * The range from the first to the last of a sequence of expressions.
     * @param operands The expressions.
     * @returns The range.
     */
    private _spanOf(operands: ExpressionSyntax[]): TextRange {
        return { start: operands[0].range.start, end: operands[operands.length - 1].range.end };
    }

    /**
     * What may be written at the caret, from the checks recorded there.
     * @returns The completion, or `undefined` where nothing was checked at the caret.
     */
    private _completion(): ManchesterCompletion | undefined {
        if (!this._completionRange || (this._expectedKinds.size === 0 && this._expectedKeywords.size === 0)) {
            return undefined;
        }

        return { range: this._completionRange, expects: [...this._expectedKinds], keywords: [...this._expectedKeywords] };
    }
}
