const OWL_NS = 'http://www.w3.org/2002/07/owl#';
const RDF_NS = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
const RDFS_NS = 'http://www.w3.org/2000/01/rdf-schema#';
const XSD_NS = 'http://www.w3.org/2001/XMLSchema#';

/**
 * The IRIs of the terms the class expressions and data ranges of the Manchester syntax are written
 * in RDF with, by the OWL 2 mapping to RDF graphs.
 * https://www.w3.org/TR/owl2-mapping-to-rdf/
 */
export const ManchesterVocabulary = {
    rdfType: `${RDF_NS}type`,
    rdfFirst: `${RDF_NS}first`,
    rdfRest: `${RDF_NS}rest`,
    rdfNil: `${RDF_NS}nil`,
    rdfLangRange: `${RDF_NS}langRange`,
    rdfsDatatype: `${RDFS_NS}Datatype`,
    owlClass: `${OWL_NS}Class`,
    owlRestriction: `${OWL_NS}Restriction`,
    owlOnProperty: `${OWL_NS}onProperty`,
    owlSomeValuesFrom: `${OWL_NS}someValuesFrom`,
    owlAllValuesFrom: `${OWL_NS}allValuesFrom`,
    owlHasValue: `${OWL_NS}hasValue`,
    owlHasSelf: `${OWL_NS}hasSelf`,
    owlMinCardinality: `${OWL_NS}minCardinality`,
    owlMaxCardinality: `${OWL_NS}maxCardinality`,
    owlCardinality: `${OWL_NS}cardinality`,
    owlMinQualifiedCardinality: `${OWL_NS}minQualifiedCardinality`,
    owlMaxQualifiedCardinality: `${OWL_NS}maxQualifiedCardinality`,
    owlQualifiedCardinality: `${OWL_NS}qualifiedCardinality`,
    owlOnClass: `${OWL_NS}onClass`,
    owlOnDataRange: `${OWL_NS}onDataRange`,
    owlIntersectionOf: `${OWL_NS}intersectionOf`,
    owlUnionOf: `${OWL_NS}unionOf`,
    owlComplementOf: `${OWL_NS}complementOf`,
    owlDatatypeComplementOf: `${OWL_NS}datatypeComplementOf`,
    owlOneOf: `${OWL_NS}oneOf`,
    owlInverseOf: `${OWL_NS}inverseOf`,
    owlOnDatatype: `${OWL_NS}onDatatype`,
    owlWithRestrictions: `${OWL_NS}withRestrictions`,
    xsdBoolean: `${XSD_NS}boolean`,
    xsdInteger: `${XSD_NS}integer`,
    xsdDecimal: `${XSD_NS}decimal`,
    xsdFloat: `${XSD_NS}float`,
    xsdString: `${XSD_NS}string`,
    xsdNonNegativeInteger: `${XSD_NS}nonNegativeInteger`
};

/**
 * The facets of a datatype restriction such as `xsd:integer[>= 0]`, as they are written, by the
 * IRI of the facet they stand for.
 */
export const MANCHESTER_FACETS: Readonly<Record<string, string>> = {
    'length': `${XSD_NS}length`,
    'minLength': `${XSD_NS}minLength`,
    'maxLength': `${XSD_NS}maxLength`,
    'pattern': `${XSD_NS}pattern`,
    'langRange': `${RDF_NS}langRange`,
    '<=': `${XSD_NS}maxInclusive`,
    '<': `${XSD_NS}maxExclusive`,
    '>=': `${XSD_NS}minInclusive`,
    '>': `${XSD_NS}minExclusive`
};

/**
 * The datatypes the Manchester syntax names by a keyword, by the keyword.
 */
export const MANCHESTER_DATATYPE_KEYWORDS: Readonly<Record<string, string>> = {
    'integer': ManchesterVocabulary.xsdInteger,
    'decimal': ManchesterVocabulary.xsdDecimal,
    'float': ManchesterVocabulary.xsdFloat,
    'string': ManchesterVocabulary.xsdString
};

/**
 * The keywords of the class expressions and data ranges of the Manchester syntax, which a name
 * that is written like one has to be quoted to be told apart from.
 */
export const MANCHESTER_KEYWORDS: readonly string[] = [
    'some', 'only', 'value', 'min', 'max', 'exactly', 'Self', 'and', 'that', 'or', 'not', 'inverse',
    'length', 'minLength', 'maxLength', 'pattern', 'langRange', 'true', 'false'
];
