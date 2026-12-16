<script lang="ts">
  import { privStudents, locked } from '../stores/private';
  import { t } from '../i18n';

  /**
   * The "Private / VIP" options of the analytics class dropdown. Kept in its own Private-named file so
   * High School screens never read Private data directly (guard in tests/private.test.ts).
   * Respects the PIN lock: while locked, no private name is listed.
   * `onlist` reports the listed ids (empty while locked) so the page can validate a remembered choice.
   */
  let { onlist }: { onlist: (ids: string[], locked: boolean) => void } = $props();
  $effect(() => onlist($locked ? [] : $privStudents.map((p) => p.id), $locked));
</script>

<optgroup label={$t('an.private')}>
  {#if $locked}
    <option disabled value="">{$t('an.privateLocked')}</option>
  {:else}
    {#each $privStudents as p (p.id)}<option value={'p:' + p.id}>{p.name}</option>{/each}
  {/if}
</optgroup>
