import { describe, expect, it } from 'vitest';
import { auditMarkupSource, extractContractsFromSource } from '../cli/scion.js';

describe('ScionJS static CLI contract verifier', () => {
  const sampleJs = `
    import { defineComponent, prop, signal } from 'scionjs';
    export const Search = defineComponent({
      name: 'search-panel',
      props: {
        endpoint: prop.string(),
        limit: prop.number({ default: 10 }),
      },
      refs: {
        input: { tag: 'input' },
      },
      events: ['selected'],
      setup() {
        const query = signal('');
        const items = signal([]);
        return {
          state: { query, items },
          actions: { onInput() {}, submit() {} },
        };
      },
    });
  `;

  it('validates clean HTML/Twig markup with zero diagnostics', () => {
    const { contracts, sinkViolations } = extractContractsFromSource(sampleJs, 'search.js');
    expect(sinkViolations).toEqual([]);
    expect(contracts.length).toBe(1);

    const map = new Map(contracts.map((c) => [c.name, c]));
    const html = `
      <section data-sc="search-panel" data-sc-prop-endpoint="/api/search">
        <input data-sc-ref="input" data-sc-bind="value=query" data-sc-on="input->onInput" />
        <ul data-sc-list="items" data-sc-key="id">
          <template>
            <li data-sc-bind="text=item.label"></li>
          </template>
        </ul>
      </section>
    `;
    const { diagnostics } = auditMarkupSource(html, 'search.twig', map);
    expect(diagnostics).toEqual([]);
  });

  it('catches missing required props, bad refs, typos, forbidden sinks, and missing <template>', () => {
    const { contracts } = extractContractsFromSource(sampleJs, 'search.js');
    const map = new Map(contracts.map((c) => [c.name, c]));
    const badHtml = `
      <section data-sc="search-panel">
        <div data-sc-ref="input" data-sc-bind="text=quey; attr.style=query" data-sc-on="click->submt"></div>
        <ul data-sc-list="items"></ul>
      </section>
    `;
    const { diagnostics } = auditMarkupSource(badHtml, 'bad.html', map);
    const codes = diagnostics.map((d) => d.code);
    expect(codes).toContain('SC002');
    expect(codes).toContain('SC004');
    expect(codes).toContain('SC005');
    expect(codes).toContain('SC006');
    expect(codes).toContain('SC007');
    expect(codes).toContain('SC008');
  });
});
