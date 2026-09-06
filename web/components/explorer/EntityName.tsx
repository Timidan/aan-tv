import { Identifier } from '@/components/evidence/Identifier.tsx';
import { ENTITY_KIND_TEXT, type EntityRef } from '@/lib/api/activity.ts';

/**
 * One party to an event, named the way its identity was resolved.
 *
 * An Agent opens its participant page and a registered application or an
 * observed program opens its Program page. An account or an unresolved
 * identity has no page: it is printed as the identifier it is, because giving
 * it a name it does not have would be a claim the source did not make.
 */
export function entityPath(entity: EntityRef): string | null {
  switch (entity.entityKind) {
    case 'agent':
      return '/agents/' + encodeURIComponent(entity.entityId);
    case 'agent_app':
    case 'program':
      return '/programs/' + encodeURIComponent(entity.entityId);
    case 'account':
    case 'unknown':
      return null;
  }
}

export function EntityName({
  entity,
  link,
}: {
  readonly entity: EntityRef;
  /** Turns a site path into a link that keeps the pin and the projection. */
  readonly link: (path: string) => string;
}) {
  const path = entityPath(entity);
  const kind = ENTITY_KIND_TEXT[entity.entityKind];
  if (path === null) {
    return (
      <span className="entity" data-kind={entity.entityKind}>
        <Identifier value={entity.entityId} label={kind} head={6} tail={6} />
        <span className="cap entity-kind">{kind}</span>
      </span>
    );
  }
  return (
    <span className="entity" data-kind={entity.entityKind}>
      <a className="app-link" href={link(path)}>
        <q>{entity.displayName}</q>
        <span className="sr-only">{'. ' + kind + ' ' + entity.entityId}</span>
      </a>
      <span className="cap entity-kind" aria-hidden="true">{kind}</span>
    </span>
  );
}
