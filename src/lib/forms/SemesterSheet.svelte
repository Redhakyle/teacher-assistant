<script lang="ts">
  import Sheet from '../ui/Sheet.svelte';
  import Icon from '../ui/Icon.svelte';
  import { t } from '../i18n';
  import { semesters, schoolYears } from '../stores/data';
  import { setCurrentSemester } from '../domain/semesters';
  import { semName } from '../domain/labels';
  import { closeSheet } from '../stores/sheets';
  import { go } from '../stores/router';
</script>

<Sheet open={true} title={$t('sem.switch')} onclose={closeSheet}>
  {#each [...$schoolYears].reverse() as y (y.id)}
    <h3 class="yr">{y.label}</h3>
    <div class="list">
      {#each $semesters.filter((s) => s.yearId === y.id) as s (s.id)}
        <button class="srow" class:on={s.isCurrent} onclick={async () => { await setCurrentSemester(s.id); closeSheet(); }}>
          <span>{semName(s, $t)}</span>{#if s.isCurrent}<Icon name="check" />{/if}
        </button>
      {/each}
    </div>
  {/each}
  <button class="link-btn" onclick={() => { closeSheet(); go('settings'); }}>{$t('sem.manage')}</button>
</Sheet>

<style>
  .yr { color: var(--text-2); font-size: .85rem; margin: 10px 4px 6px; }
  .list { display: flex; flex-direction: column; gap: 6px; }
  .srow { min-height: 52px; border: 0; border-radius: 14px; background: var(--surface-2); display: flex; justify-content: space-between; align-items: center; padding: 0 16px; font-weight: 650; }
  .srow.on { background: var(--accent-soft); color: var(--accent-strong); }
</style>
