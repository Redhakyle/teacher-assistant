<script lang="ts">
  import { privStudents, locked } from '../stores/private';
  import { t } from '../i18n';

  /**
   * The "Private / VIP" chips of the compare picker. Kept in its own Private-named file so High School
   * screens never read Private data directly (guard in tests/private.test.ts). Nothing listed while the
   * PIN lock is on. `onlist` reports the listed students (id + name) so the page can label and validate them.
   */
  let { selected, ontoggle, onlist }: {
    selected: ReadonlySet<string>;
    ontoggle: (id: string) => void;
    onlist: (list: { id: string; name: string }[], locked: boolean) => void;
  } = $props();
  $effect(() => onlist($locked ? [] : $privStudents.map((p) => ({ id: 'p:' + p.id, name: p.name })), $locked));
</script>

{#if !$locked && $privStudents.length}
  <div class="grp">
    <h3>{$t('an.private')}</h3>
    <div class="chips">
      {#each $privStudents as p (p.id)}
        <button type="button" class="chip-toggle" aria-pressed={selected.has('p:' + p.id)} onclick={() => ontoggle('p:' + p.id)}><bdi>{p.name}</bdi></button>
      {/each}
    </div>
  </div>
{/if}

<style>
  h3 { font-size: .8rem; color: var(--text-2); margin: 10px 2px 6px; font-weight: 700; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
</style>
