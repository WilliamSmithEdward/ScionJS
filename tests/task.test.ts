import { describe, expect, it } from 'vitest';
import { createApp, createTask, defineComponent, flush, sleep } from 'scionjs';

describe('ScionJS async & cancellation task lifecycle', () => {
  it('aborts superseded runs in latest mode and never lets stale results overwrite newer ones', async () => {
    const aborts: string[] = [];
    const task = createTask(
      async (signal, label: string, delayMs: number) => {
        signal.addEventListener('abort', () => aborts.push(label));
        await sleep(delayMs, signal);
        return `result:${label}`;
      },
      { mode: 'latest', initialData: '' }
    );

    const p1 = task.run('slow', 60);
    const p2 = task.run('fast', 10);

    const [r1, r2] = await Promise.all([p1, p2]);
    flush();

    expect(r1).toBeUndefined();
    expect(r2).toBe('result:fast');
    expect(aborts).toEqual(['slow']);
    expect(task.data.value).toBe('result:fast');
    expect(task.abortedCount.value).toBe(1);
    expect(task.status.value).toBe('resolved');
  });

  it('drops concurrent calls in drop mode and serializes in enqueue mode', async () => {
    const dropTask = createTask(
      async (signal, n: number) => {
        await sleep(25, signal);
        return n;
      },
      { mode: 'drop' }
    );

    const d1 = dropTask.run(1);
    const d2 = dropTask.run(2);
    expect(await d2).toBeUndefined();
    expect(await d1).toBe(1);

    const order: number[] = [];
    const enqueueTask = createTask(
      async (signal, n: number) => {
        order.push(n);
        await sleep(10, signal);
        return n * 10;
      },
      { mode: 'enqueue' }
    );

    const e1 = enqueueTask.run(1);
    const e2 = enqueueTask.run(2);
    const e3 = enqueueTask.run(3);

    expect(await Promise.all([e1, e2, e3])).toEqual([10, 20, 30]);
    expect(order).toEqual([1, 2, 3]);
  });

  it('automatically aborts active tasks when the owning component disconnects', async () => {
    let wasAborted = false;
    const AsyncComp = defineComponent({
      name: 'async-box',
      setup({ task }) {
        const loader = task(async (signal) => {
          signal.addEventListener('abort', () => {
            wasAborted = true;
          });
          await sleep(500, signal);
          return 'done';
        });
        return {
          state: { loader },
          actions: {
            go() {
              void loader.run();
            },
          },
        };
      },
    });

    const root = document.createElement('div');
    const host = document.createElement('div');
    host.setAttribute('data-sc', 'async-box');
    const btn = document.createElement('button');
    btn.setAttribute('data-sc-on', 'click->go');
    host.append(btn);
    root.append(host);
    document.body.append(root);

    const app = createApp({ components: [AsyncComp], root }).start();
    btn.click();
    expect(wasAborted).toBe(false);

    host.remove();
    await new Promise((r) => setTimeout(r, 0));
    expect(wasAborted).toBe(true);
    app.stop();
  });
});
