export const INTEGRATION_TAGS = ['div', 'section', 'article', 'aside', 'figure', 'header', 'footer'] as const;
export type IntegrationTag = typeof INTEGRATION_TAGS[number];
export type IntegrationAttribute = { name: string; value: string };
export type IntegrationPart = 'HTML' | 'CSS' | 'JS';
export const INTEGRATION_FILE_DEFAULTS: Record<IntegrationPart, { name: string; extension: string }> = {
  HTML: { name: 'carousel-markup', extension: 'html' },
  CSS: { name: 'carousel', extension: 'css' },
  JS: { name: 'carousel-embed', extension: 'js' },
};

const ATTRIBUTE_NAME = /^[A-Za-z_:][A-Za-z0-9:._-]*$/;

export function integrationAttributeError(name: string, attributes: readonly IntegrationAttribute[]): string | null {
  const cleanName = name.trim();
  if (!ATTRIBUTE_NAME.test(cleanName)) return 'Enter a valid HTML attribute name.';
  if (/^on/i.test(cleanName)) return 'Event-handler attributes are not supported.';
  if (cleanName.toLowerCase() === 'data-carousel') return 'The data-carousel attribute is added automatically.';
  if (attributes.some((attribute) => attribute.name.trim().toLowerCase() === cleanName.toLowerCase())) return 'That attribute is already added.';
  return null;
}

function escapeAttribute(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[character] as string));
}

export function buildIntegrationMarkup(tag: IntegrationTag, attributes: readonly IntegrationAttribute[]): string {
  if (!INTEGRATION_TAGS.includes(tag)) throw new Error('Unsupported HTML tag.');
  const seen: IntegrationAttribute[] = [];
  const renderedAttributes = attributes.map(({ name, value }) => {
    const error = integrationAttributeError(name, seen);
    if (error) throw new Error(error);
    seen.push({ name: name.trim(), value });
    return ` ${name.trim()}="${escapeAttribute(value)}"`;
  }).join('');
  return `<${tag} data-carousel${renderedAttributes}>\n</${tag}>`;
}

export function integrationDownloadName(part: IntegrationPart, name: string): string {
  const defaults = INTEGRATION_FILE_DEFAULTS[part];
  const safeName = name.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').replace(/^\.+|\.+$/g, '').trim();
  return `${safeName || defaults.name}.${defaults.extension}`;
}
