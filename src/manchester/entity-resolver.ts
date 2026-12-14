import type { ManchesterEntityKind } from './entity-kind.js';
import type { ManchesterName } from './manchester-name.js';

/**
 * What a name resolves to: the IRI of the one entity it stands for, or the IRIs of all entities it
 * may stand for where it is ambiguous, such as a label several entities share.
 */
export type ManchesterNameResolution = { iri: string } | { ambiguous: string[] };

/**
 * Tells what the names of a Manchester text stand for: resolves prefixed names, simple names and
 * labels to IRIs, and tells the kind of an entity, which decides how a restriction is written in
 * RDF where the syntax does not, such as whether a qualified cardinality is on a class or on a
 * data range.
 */
export interface ManchesterEntityResolver {
    /**
     * Resolve a name that is not a full IRI.
     * @param name The name.
     * @returns The resolution, or `undefined` where the name stands for no known entity.
     */
    resolve(name: ManchesterName): ManchesterNameResolution | undefined;

    /**
     * Tell the kind of an entity.
     * @param iri The IRI of the entity.
     * @returns The kind, or `undefined` where it is not known.
     */
    kindOf(iri: string): ManchesterEntityKind | undefined;
}
