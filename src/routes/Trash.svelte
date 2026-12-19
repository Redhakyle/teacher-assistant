<script lang="ts">
  import { t, fmt, type Key } from '../lib/i18n';
  import { back, go } from '../lib/stores/router';
  import { live } from '../lib/stores/data';
  import { db } from '../lib/db/db';
  import { askConfirm } from '../lib/stores/confirm';
  import { toast } from '../lib/stores/toast';
  import { restoreTrash, purgeTrash, purgeExpired, daysLeft } from '../lib/domain/trash';
  import Icon from '../lib/ui/Icon.svelte';
  import type { TrashItem, TrashCounts } from '../lib/db/types';

  // Recently deleted (Phase 5): everything deleted in the last 30 days, newest first. Synced like other data.
  const items = live(async () => (await db.trash.toArray()).filter((i) => !i.deleted).sort((a, b) => b.deletedAt - a.deletedAt), [] as TrashItem[]);
  $effect(() => { purgeExpired().catch(console.error); });

  let busy = $state('');
  const DETAIL: (keyof TrashCounts)[] = ['attendance', 'events', 'marks', 'caBases', 'seats', 'groups', 'items', 'sessions', 'timetable', 'layouts', 'calendar'];
  const detail = (c: TrashCounts) => DETAIL.filter((k) => (c[k] ?? 0) > 0).map((k) => $t(`del.${k}` as Key, { n: c[k]! })).join(' · ');

  async function doRestore(i: TrashItem) {
    busy = i.id;
    try {
      const r = await restoreTrash(i.id);
      toast(r.renumbered ? $t('trash.renumbered') : $t('trash.restored'), i.kind === 'class' ? { action: () => go('class/' + i.classId), actionLabel: i.label }
        : i.kind === 'assessment' ? { action: () => go('results/' + i.classId), actionLabel: $t('res.open') } : {});
    } catch (e) { console.error(e); toast($t('bk.failed')); }
    finally { busy = ''; }
  }
  async function forever(i: TrashItem) {
    if (!(await askConfirm($t('trash.foreverQ'), $t('trash.forever'), { text: $t('trash.foreverText') }))) return;
    busy = i.id;
    try { if (await purgeTrash(i.id)) toast($t('trash.purged')); } finally { busy = ''; }
  }
</script>

<div class="page">
  <div class="page-title">
    <button class="bk" onclick={() => back('more')} aria-label={$t('common.back')}><Icon name="back" /></button>
    <h1>{$t('trash.title')}</h1>
  </div>
  <p class="hint">{$t('trash.hint')}</p>

  {#if !$items.length}
    <div class="card"><p class="empty">{$t('trash.empty')}</p></div>
  {:else}
    <ul class="list">
      {#each $items as i (i.id)}
        <li class="card item">
          <div class="head">
            <span class="b" class:cls={i.kind === 'class'} class:res={i.kind === 'assessment'}><Icon name={i.kind === 'class' ? 'classes' : i.kind === 'assessment' ? 'tests' : 'users'} size={20} /></span>
            <div class="txt">
              <strong dir="auto">{i.kind === 'class' ? $t('trash.classItem', { name: i.label }) : i.kind === 'assessment' ? $t('trash.assessmentItem', { name: i.label, cls: i.names[0] ?? '' }) : $t('trash.studentsItem', { n: i.counts.students, cls: i.label })}</strong>
              {#if i.names.length && i.kind !== 'assessment'}<span class="names" dir="auto">{i.names.join(' · ')}{i.counts.students > i.names.length ? ' …' : ''}</span>{/if}
              <span class="meta">{$t('trash.deletedOn', { d: $fmt.date(new Date(i.deletedAt), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) })} · {$t('trash.daysLeft', { n: daysLeft(i) })}</span>
              {#if detail(i.counts)}<span class="meta">{detail(i.counts)}</span>{/if}
            </div>
          </div>
          <div class="acts">
            <button class="btn" onclick={() => doRestore(i)} disabled={busy === i.id}><Icon name="undo" size={18} />{$t('trash.restore')}</button>
            <button class="btn danger-ghost" onclick={() => forever(i)} disabled={busy === i.id}>{$t('trash.forever')}</button>
          </div>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .bk { width: var(--tap); height: var(--tap); border-radius: 50%; border: 0; background: var(--surface); box-shadow: var(--shadow-1); display: grid; place-items: center; }
  .hint { color: var(--text-2); font-size: .88rem; margin: 0 4px 14px; }
  .list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
  .item { display: flex; flex-direction: column; gap: 12px; }
  .head { display: flex; gap: 12px; align-items: flex-start; }
  .b { width: 40px; height: 40px; border-radius: 12px; background: var(--yellow); color: var(--yellow-ink); display: grid; place-items: center; flex: none; }
  .b.cls { background: var(--pink); color: var(--pink-ink); }
  .b.res { background: var(--lilac); color: var(--lilac-ink); }
  .txt { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1; }
  .txt strong { overflow-wrap: anywhere; }
  .names { color: var(--text-2); font-size: .88rem; overflow-wrap: anywhere; }
  .meta { color: var(--text-3); font-size: .8rem; }
  .acts { display: flex; gap: 8px; flex-wrap: wrap; }
  .acts .btn { flex: 1; min-width: 140px; gap: 8px; }
</style>
