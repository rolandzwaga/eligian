import { DomUtils, parseDocument } from 'htmlparser2';

/** Text as a browser shows it: `&eacute;`, `&#x27;` and `&lt;` as their characters */
export const decodeEntities = (text: string): string =>
  text.replace(/&(?:#\d+|#x[\da-f]+|[a-z][a-z\d]*);/gi, entity =>
    DomUtils.textContent(parseDocument(entity))
  );
