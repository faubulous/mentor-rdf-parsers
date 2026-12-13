/**
 * A name of an entity as it is written in the Manchester syntax.
 */
export interface ManchesterName {
    /**
     * How the name is written: a full IRI in angle brackets, a prefixed name, a simple name, or a
     * name in single quotes such as a label with spaces.
     */
    form: 'iri' | 'prefixed' | 'simple' | 'quoted';

    /**
     * The name without its brackets or quotes and with its escapes resolved: the IRI, the prefixed
     * name, or the name itself.
     */
    text: string;
}
