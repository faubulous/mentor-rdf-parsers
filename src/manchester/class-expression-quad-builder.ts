import type { BlankNode, Literal, NamedNode, Quad, Quad_Object, Quad_Subject } from '@rdfjs/types';
import { RdfDataFactory } from '../data-factory.js';
import { getLanguageTag } from '../reader-helpers.js';
import { MANCHESTER_DATATYPE_KEYWORDS, MANCHESTER_FACETS, ManchesterVocabulary } from './vocabulary.js';
import type { ManchesterEntityKind } from './entity-kind.js';
import type { ManchesterEntityResolver } from './entity-resolver.js';
import type { ManchesterProblem } from './manchester-problem.js';
import type { TextRange } from './text-range.js';
import type {
    BooleanSyntax,
    ComplementSyntax,
    ExpressionSyntax,
    FacetRestrictionSyntax,
    LiteralSyntax,
    NameSyntax,
    OneOfSyntax,
    PropertySyntax,
    RestrictionSyntax
} from './class-expression-syntax.js';

/**
 * Whether an expression is a class expression or a data range.
 */
export type ExpressionSort = 'class' | 'data';

/**
 * How each kind of entity is named in a problem.
 */
const KIND_NAMES: Record<ManchesterEntityKind, string> = {
    class: 'a class',
    objectProperty: 'an object property',
    dataProperty: 'a data property',
    datatype: 'a datatype',
    individual: 'an individual'
};

/**
 * The predicates of the restrictions of each cardinality keyword: without a filler, and with one.
 */
const CARDINALITY_PREDICATES: Record<string, [string, string]> = {
    min: [ManchesterVocabulary.owlMinCardinality, ManchesterVocabulary.owlMinQualifiedCardinality],
    max: [ManchesterVocabulary.owlMaxCardinality, ManchesterVocabulary.owlMaxQualifiedCardinality],
    exactly: [ManchesterVocabulary.owlCardinality, ManchesterVocabulary.owlQualifiedCardinality]
};

/**
 * A blank node the builder writes statements about, with its statements.
 */
interface BuiltNode {
    term: BlankNode;
    quads: Quad[];
}

/**
 * Builds the RDF statements of the syntax of class expressions and data ranges by the OWL 2 mapping
 * to RDF graphs: resolves their names, tells class expressions from data ranges by the kinds of the
 * entities they name, and reports names that stand for no entity, for several, or for one of a kind
 * that may not be written where it is.
 */
export class ClassExpressionQuadBuilder {
    /**
     * The IRI each name token resolved to, by the index of its token.
     */
    readonly resolvedTokens = new Map<number, string>();

    /**
     * The problems met so far.
     */
    readonly problems: ManchesterProblem[] = [];

    private readonly _resolved = new Map<number, string | null>();

    private _nodes: BuiltNode[] = [];

    /**
     * @param _resolver The resolver of names and entity kinds.
     * @param _tokenImages The images of the tokens, by index, to name names in problems as written.
     */
    constructor(private readonly _resolver: ManchesterEntityResolver, private readonly _tokenImages: readonly string[]) {
    }

    /**
     * Build the statements of an expression.
     * @param syntax The syntax of the expression.
     * @param expected Whether a class expression or a data range is expected.
     * @returns The term of the expression and the statements about its blank nodes, or `undefined`
     * where it has problems.
     */
    build(syntax: ExpressionSyntax, expected: ExpressionSort): { term: Quad_Object; quads: Quad[] } | undefined {
        const problemCount = this.problems.length;

        this._nodes = [];

        const term = this._expression(syntax, expected);
        const quads = this._nodes.flatMap(node => node.quads);

        return this.problems.length === problemCount && term ? { term, quads } : undefined;
    }

    /**
     * Build an expression where a class expression or data range is expected.
     * @param syntax The syntax.
     * @param expected What is expected.
     * @returns The term, or `undefined` where it has problems.
     */
    private _expression(syntax: ExpressionSyntax, expected: ExpressionSort): Quad_Object | undefined {
        const sort = this._sortOf(syntax) ?? expected;

        if (sort !== expected) {
            this._problem(syntax, `Expected ${expected === 'class' ? 'a class expression' : 'a data range'}, found ${sort === 'class' ? 'a class expression' : 'a data range'}`);

            return undefined;
        }

        switch (syntax.type) {
            case 'name':
                return this._namedNode(syntax, sort === 'class' ? ['class'] : ['datatype']);
            case 'and':
            case 'or':
                return this._boolean(syntax, sort);
            case 'not':
                return this._complement(syntax, sort);
            case 'oneOf':
                return this._oneOf(syntax, sort);
            case 'facets':
                return this._facets(syntax);
            case 'restriction':
                return this._restriction(syntax);
            default:
                this._problem(syntax, 'Expected a class expression, found a literal');

                return undefined;
        }
    }

    /**
     * Build an intersection or union.
     * @param syntax The syntax.
     * @param sort Whether it is of classes or of data ranges.
     * @returns The blank node of the expression.
     */
    private _boolean(syntax: BooleanSyntax, sort: ExpressionSort): BlankNode {
        const node = this._node(sort === 'class' ? ManchesterVocabulary.owlClass : ManchesterVocabulary.rdfsDatatype);
        const predicate = syntax.type === 'and' ? ManchesterVocabulary.owlIntersectionOf : ManchesterVocabulary.owlUnionOf;
        const list = this._list(syntax.operands.map(operand => () => this._expression(operand, sort)));

        this._add(node, predicate, list);

        return node.term;
    }

    /**
     * Build a complement.
     * @param syntax The syntax.
     * @param sort Whether it is of a class expression or of a data range.
     * @returns The blank node of the expression.
     */
    private _complement(syntax: ComplementSyntax, sort: ExpressionSort): BlankNode {
        const node = this._node(sort === 'class' ? ManchesterVocabulary.owlClass : ManchesterVocabulary.rdfsDatatype);
        const predicate = sort === 'class' ? ManchesterVocabulary.owlComplementOf : ManchesterVocabulary.owlDatatypeComplementOf;

        this._add(node, predicate, this._expression(syntax.operand, sort));

        return node.term;
    }

    /**
     * Build an enumeration of individuals or literals.
     * @param syntax The syntax.
     * @param sort Whether it enumerates individuals or literals.
     * @returns The blank node of the expression.
     */
    private _oneOf(syntax: OneOfSyntax, sort: ExpressionSort): BlankNode {
        const node = this._node(sort === 'class' ? ManchesterVocabulary.owlClass : ManchesterVocabulary.rdfsDatatype);
        const list = this._list(syntax.items.map(item => () => this._individualOrLiteral(item, sort)));

        this._add(node, ManchesterVocabulary.owlOneOf, list);

        return node.term;
    }

    /**
     * Build a datatype restricted by facets.
     * @param syntax The syntax.
     * @returns The blank node of the data range.
     */
    private _facets(syntax: FacetRestrictionSyntax): BlankNode {
        const node = this._node(ManchesterVocabulary.rdfsDatatype);

        this._add(node, ManchesterVocabulary.owlOnDatatype, this._namedNode(syntax.datatype, ['datatype']));

        const restrictions = syntax.facets.map(({ facet, value }) => () => {
            const restriction = this._node();

            this._add(restriction, MANCHESTER_FACETS[facet], this._literal(value));

            return restriction.term;
        });

        this._add(node, ManchesterVocabulary.owlWithRestrictions, this._list(restrictions));

        return node.term;
    }

    /**
     * Build a restriction.
     * @param syntax The syntax.
     * @returns The blank node of the restriction.
     */
    private _restriction(syntax: RestrictionSyntax): BlankNode {
        const node = this._node(ManchesterVocabulary.owlRestriction);
        const property = this._property(syntax.property);
        const fillerSort = this._fillerSortOf(syntax);

        this._add(node, ManchesterVocabulary.owlOnProperty, property);

        switch (syntax.quantifier) {
            case 'some':
                this._add(node, ManchesterVocabulary.owlSomeValuesFrom, this._expression(syntax.filler, fillerSort));
                break;
            case 'only':
                this._add(node, ManchesterVocabulary.owlAllValuesFrom, this._expression(syntax.filler, fillerSort));
                break;
            case 'value':
                this._add(node, ManchesterVocabulary.owlHasValue, this._individualOrLiteral(syntax.filler as NameSyntax | LiteralSyntax, fillerSort));
                break;
            case 'Self':
                this._expectObjectProperty(syntax, 'Self');
                this._add(node, ManchesterVocabulary.owlHasSelf, RdfDataFactory.literal('true', RdfDataFactory.namedNode(ManchesterVocabulary.xsdBoolean)));
                break;
            default:
                this._cardinality(node, syntax, fillerSort);
        }

        return node.term;
    }

    /**
     * Add the statements of a cardinality restriction: its number, and its filler where it has one.
     * @param node The node of the restriction.
     * @param syntax The syntax.
     * @param fillerSort Whether the filler is a class expression or a data range.
     */
    private _cardinality(node: BuiltNode, syntax: RestrictionSyntax, fillerSort: ExpressionSort): void {
        const [unqualified, qualified] = CARDINALITY_PREDICATES[syntax.quantifier];
        const number = RdfDataFactory.literal(syntax.cardinality, RdfDataFactory.namedNode(ManchesterVocabulary.xsdNonNegativeInteger));

        if (!syntax.filler) {
            this._add(node, unqualified, number);

            return;
        }

        const onFiller = fillerSort === 'class' ? ManchesterVocabulary.owlOnClass : ManchesterVocabulary.owlOnDataRange;

        this._add(node, qualified, number);
        this._add(node, onFiller, this._expression(syntax.filler, fillerSort));
    }

    /**
     * Build a property expression: the IRI of the property, or the blank node of its inverse.
     * @param syntax The syntax.
     * @returns The term.
     */
    private _property(syntax: PropertySyntax): NamedNode | BlankNode | undefined {
        if (!syntax.inverse) {
            return this._namedNode(syntax.name, ['objectProperty', 'dataProperty']);
        }

        const node = this._node();

        this._add(node, ManchesterVocabulary.owlInverseOf, this._namedNode(syntax.name, ['objectProperty']));

        return node.term;
    }

    /**
     * Build an individual or a literal, as the value of a restriction or an item of an enumeration.
     * @param syntax The syntax.
     * @param sort Whether an individual or a literal is expected.
     * @returns The term.
     */
    private _individualOrLiteral(syntax: NameSyntax | LiteralSyntax, sort: ExpressionSort): Quad_Object | undefined {
        if (syntax.type === 'literal') {
            if (sort === 'class') {
                this._problem(syntax, 'Expected an individual, found a literal');
            }

            return this._literal(syntax);
        }

        if (sort === 'data') {
            this._problem(syntax, `Expected a literal, found ${this._tokenImages[syntax.token]}`);
        }

        return this._namedNode(syntax, ['individual', 'class']);
    }

    /**
     * Build a literal.
     * @param syntax The syntax.
     * @returns The literal.
     */
    private _literal(syntax: LiteralSyntax): Literal {
        if (syntax.language) {
            return RdfDataFactory.literal(syntax.lexical, getLanguageTag(syntax.language));
        }

        if (syntax.datatype === undefined) {
            return RdfDataFactory.literal(syntax.lexical);
        }

        const datatype = typeof syntax.datatype === 'string'
            ? RdfDataFactory.namedNode(syntax.datatype)
            : this._namedNode(syntax.datatype, ['datatype']);

        return RdfDataFactory.literal(syntax.lexical, datatype);
    }

    /**
     * Resolve a name to the IRI of an entity, reporting a name that stands for no entity, for
     * several, or for one of a kind other than those allowed.
     * @param syntax The syntax of the name.
     * @param kinds The kinds of entities allowed.
     * @returns The IRI, or `undefined` where it does not resolve.
     */
    private _namedNode(syntax: NameSyntax, kinds: readonly ManchesterEntityKind[]): NamedNode | undefined {
        const iri = this._resolve(syntax, kinds.includes('datatype'));

        if (iri === undefined) {
            return undefined;
        }

        const kind = this._resolver.kindOf(iri);

        if (kind && !kinds.includes(kind)) {
            this._problem(syntax, `Expected ${kinds.map(allowed => KIND_NAMES[allowed]).join(' or ')}, found ${KIND_NAMES[kind]} ${this._tokenImages[syntax.token]}`);

            return undefined;
        }

        return RdfDataFactory.namedNode(iri);
    }

    /**
     * Resolve a name to an IRI, once per token.
     * @param syntax The syntax of the name.
     * @param datatype Whether a datatype is expected, which a datatype keyword such as `integer`
     * names where nothing else is named so.
     * @returns The IRI, or `undefined` where it does not resolve.
     */
    private _resolve(syntax: NameSyntax, datatype = false): string | undefined {
        if (!this._resolved.has(syntax.token)) {
            this._resolved.set(syntax.token, this._resolveName(syntax, datatype) ?? null);
        }

        const iri = this._resolved.get(syntax.token) ?? undefined;

        if (iri !== undefined) {
            this.resolvedTokens.set(syntax.token, iri);
        }

        return iri;
    }

    /**
     * Resolve a name to an IRI, reporting a name that stands for no entity or for several.
     * @param syntax The syntax of the name.
     * @param datatype Whether a datatype keyword resolves.
     * @returns The IRI, or `undefined` where it does not resolve.
     */
    private _resolveName(syntax: NameSyntax, datatype: boolean): string | undefined {
        if (syntax.name.form === 'iri') {
            return syntax.name.text;
        }

        const resolution = this._resolver.resolve(syntax.name);
        const image = this._tokenImages[syntax.token];

        if (resolution === undefined) {
            const keyword = syntax.name.form === 'simple' ? MANCHESTER_DATATYPE_KEYWORDS[syntax.name.text] : undefined;

            if (datatype && keyword) {
                return keyword;
            }

            this._problem(syntax, `Unknown name ${image}`);

            return undefined;
        }

        if ('ambiguous' in resolution) {
            this._problem(syntax, `${image} is ambiguous: it names ${resolution.ambiguous.map(iri => `<${iri}>`).join(', ')}`);

            return undefined;
        }

        return resolution.iri;
    }

    /**
     * Tell whether an expression is a class expression or a data range from what it is written of.
     * @param syntax The syntax.
     * @returns The sort, or `undefined` where it does not tell, such as a name of no known kind.
     */
    private _sortOf(syntax: ExpressionSyntax): ExpressionSort | undefined {
        switch (syntax.type) {
            case 'name':
                return this._sortOfName(syntax);
            case 'and':
            case 'or':
                return syntax.operands.map(operand => this._sortOf(operand)).find(sort => sort !== undefined);
            case 'not':
                return this._sortOf(syntax.operand);
            case 'oneOf':
                return syntax.items[0].type === 'literal' ? 'data' : 'class';
            case 'restriction':
                return 'class';
            default:
                return 'data';
        }
    }

    /**
     * Tell whether a name stands for a class or a datatype from the kind of its entity.
     * @param syntax The syntax of the name.
     * @returns The sort, or `undefined` where its kind is neither or not known.
     */
    private _sortOfName(syntax: NameSyntax): ExpressionSort | undefined {
        const iri = this._resolve(syntax, true);
        const kind = iri !== undefined ? this._resolver.kindOf(iri) : undefined;

        if (kind === 'class') {
            return 'class';
        }

        if (kind === 'datatype' || (iri !== undefined && Object.values(MANCHESTER_DATATYPE_KEYWORDS).includes(iri) && !kind)) {
            return 'data';
        }

        return undefined;
    }

    /**
     * Tell whether the filler of a restriction is a class expression or a data range: from the kind
     * of its property, else from the filler itself, else a class expression.
     * @param syntax The syntax of the restriction.
     * @returns The sort.
     */
    private _fillerSortOf(syntax: RestrictionSyntax): ExpressionSort {
        const iri = syntax.property.inverse ? undefined : this._resolve(syntax.property.name);
        const kind = iri !== undefined ? this._resolver.kindOf(iri) : undefined;

        if (kind === 'dataProperty') {
            return 'data';
        }

        if (kind === 'objectProperty' || syntax.property.inverse || !syntax.filler) {
            return 'class';
        }

        return this._sortOf(syntax.filler) ?? 'class';
    }

    /**
     * Report a `Self` restriction or the like on a data property, which only object properties take.
     * @param syntax The syntax of the restriction.
     * @param keyword The keyword of the restriction.
     */
    private _expectObjectProperty(syntax: RestrictionSyntax, keyword: string): void {
        const iri = this._resolve(syntax.property.name);

        if (iri !== undefined && this._resolver.kindOf(iri) === 'dataProperty') {
            this._problem(syntax, `'${keyword}' takes an object property, found ${KIND_NAMES.dataProperty} ${this._tokenImages[syntax.property.name.token]}`);
        }
    }

    /**
     * Build a list of terms, each built when its item is.
     * @param items The builders of the items.
     * @returns The head of the list.
     */
    private _list(items: (() => Quad_Object | undefined)[]): Quad_Object {
        if (items.length === 0) {
            return RdfDataFactory.namedNode(ManchesterVocabulary.rdfNil);
        }

        const cells = items.map(() => this._node());

        cells.forEach((cell, index) => {
            const rest = cells[index + 1]?.term ?? RdfDataFactory.namedNode(ManchesterVocabulary.rdfNil);

            this._add(cell, ManchesterVocabulary.rdfFirst, items[index]());
            this._add(cell, ManchesterVocabulary.rdfRest, rest);
        });

        return cells[0].term;
    }

    /**
     * Create a blank node to write statements about, typed where a type is given.
     * @param type The IRI of its type.
     * @returns The node.
     */
    private _node(type?: string): BuiltNode {
        const node: BuiltNode = { term: RdfDataFactory.blankNode(), quads: [] };

        this._nodes.push(node);

        if (type) {
            this._add(node, ManchesterVocabulary.rdfType, RdfDataFactory.namedNode(type));
        }

        return node;
    }

    /**
     * Add a statement about a node, unless its object did not build.
     * @param node The node.
     * @param predicate The IRI of the predicate.
     * @param object The object.
     */
    private _add(node: BuiltNode, predicate: string, object: Quad_Object | undefined): void {
        if (object) {
            node.quads.push(RdfDataFactory.quad(node.term as Quad_Subject, RdfDataFactory.namedNode(predicate), object));
        }
    }

    /**
     * Report a problem.
     * @param syntax The syntax the problem is at.
     * @param message The message.
     */
    private _problem(syntax: { range: TextRange }, message: string): void {
        this.problems.push({ range: syntax.range, message });
    }
}
