import { afterEach, describe, expect, it } from 'vitest';
import { createApp, defineComponent, flush, signal } from 'scionjs';

interface TodoItem {
  id: string;
  title: string;
  done: boolean;
}

describe('ScionJS keyed <template> list reconciliation', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it('preserves exact DOM node identity across reorders, updates, and SSR adoption', () => {
    const items = signal<TodoItem[]>([
      { id: 'a', title: 'Alpha', done: false },
      { id: 'b', title: 'Beta', done: true },
      { id: 'c', title: 'Gamma', done: false },
    ]);
    const clickedKeys: string[] = [];

    const Board = defineComponent({
      name: 'todo-board',
      setup() {
        return {
          state: { items },
          actions: {
            pick(_e, { key }) {
              if (key) clickedKeys.push(key);
            },
          },
        };
      },
    });

    const root = document.createElement('div');
    const host = document.createElement('div');
    host.setAttribute('data-sc', 'todo-board');

    const ul = document.createElement('ul');
    ul.setAttribute('data-sc-list', 'items');
    ul.setAttribute('data-sc-key', 'id');

    // Pre-rendered SSR node for key "a" (simulating Twig SSR)
    const ssrLi = document.createElement('li');
    ssrLi.setAttribute('data-sc-item-key', 'a');
    const ssrSpan = document.createElement('span');
    ssrSpan.setAttribute('data-sc-bind', 'text=item.title');
    ssrSpan.textContent = 'Alpha';
    const ssrBtn = document.createElement('button');
    ssrBtn.type = 'button';
    ssrBtn.setAttribute('data-sc-on', 'click->pick');
    ssrLi.append(ssrSpan, ssrBtn);
    ul.append(ssrLi);

    const tpl = document.createElement('template');
    const tplLi = document.createElement('li');
    const tplSpan = document.createElement('span');
    tplSpan.setAttribute('data-sc-bind', 'text=item.title');
    const tplBtn = document.createElement('button');
    tplBtn.type = 'button';
    tplBtn.setAttribute('data-sc-on', 'click->pick');
    tplLi.append(tplSpan, tplBtn);
    tpl.content.append(tplLi);
    ul.append(tpl);

    host.append(ul);
    root.append(host);
    document.body.append(root);

    const app = createApp({ components: [Board], root }).start();

    const getLis = () => Array.from(ul.querySelectorAll('li'));
    expect(getLis().length).toBe(3);
    // SSR node "a" must be adopted in-place without recreation!
    expect(getLis()[0]).toBe(ssrLi);

    const nodeA = getLis()[0]!;
    const nodeB = getLis()[1]!;
    const nodeC = getLis()[2]!;

    // Reorder + update item "b" + append "d"
    items.value = [
      { id: 'c', title: 'Gamma', done: false },
      { id: 'a', title: 'Alpha', done: false },
      { id: 'b', title: 'Beta Prime', done: true },
      { id: 'd', title: 'Delta', done: false },
    ];
    flush();

    const reordered = getLis();
    expect(reordered.map((li) => li.getAttribute('data-sc-item-key'))).toEqual([
      'c',
      'a',
      'b',
      'd',
    ]);
    expect(reordered[0]).toBe(nodeC);
    expect(reordered[1]).toBe(nodeA);
    expect(reordered[2]).toBe(nodeB);
    expect(nodeB.querySelector('span')?.textContent).toBe('Beta Prime');

    // Click button inside adopted SSR node "a" and cloned node "d"
    nodeA.querySelector('button')?.click();
    reordered[3]?.querySelector('button')?.click();
    expect(clickedKeys).toEqual(['a', 'd']);

    app.stop();
  });

  it('preserves nested [data-sc] child component instances across keyed list reorders', async () => {
    let childSetupCalls = 0;
    const rows = signal([
      { id: '1', label: 'First' },
      { id: '2', label: 'Second' },
      { id: '3', label: 'Third' },
    ]);

    const RowStamp = defineComponent({
      name: 'row-stamp',
      setup() {
        childSetupCalls += 1;
        const stamp = signal(`#${childSetupCalls}`);
        return { state: { stamp }, actions: {} };
      },
    });

    const ListHost = defineComponent({
      name: 'list-host',
      setup() {
        return { state: { rows }, actions: {} };
      },
    });

    const root = document.createElement('div');
    const host = document.createElement('div');
    host.setAttribute('data-sc', 'list-host');
    const ul = document.createElement('ul');
    ul.setAttribute('data-sc-list', 'rows');
    ul.setAttribute('data-sc-key', 'id');
    const tpl = document.createElement('template');
    const li = document.createElement('li');
    const badge = document.createElement('span');
    badge.setAttribute('data-sc', 'row-stamp');
    badge.setAttribute('data-sc-bind', 'text=stamp');
    li.append(badge);
    tpl.content.append(li);
    ul.append(tpl);
    host.append(ul);
    root.append(host);
    document.body.append(root);

    const app = createApp({ components: [ListHost, RowStamp], root }).start();
    expect(childSetupCalls).toBe(3);

    rows.value = [...rows.peek()].reverse();
    flush();
    await new Promise((r) => setTimeout(r, 0));

    expect(childSetupCalls).toBe(3);
    const stamps = Array.from(ul.querySelectorAll('li span')).map((el) => el.textContent);
    expect(stamps).toEqual(['#3', '#2', '#1']);

    app.stop();
  });
});
