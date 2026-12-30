<script lang="ts">
  import Sheet from '../ui/Sheet.svelte';
  import { t } from '../i18n';
  import { MAX_TEMPLATE_NAME } from '../domain/lessonTemplates';
  // Asks for a template name (save as, rename). z above the templates sheet.
  let { title, initial = '', onsave, onclose }: { title: string; initial?: string; onsave: (name: string) => void; onclose: () => void } = $props();
  // svelte-ignore state_referenced_locally
  let name = $state(initial);
  let input: HTMLInputElement | undefined = $state();
  $effect(() => { const el = input; const h = setTimeout(() => { el?.focus(); el?.select(); }, 50); return () => clearTimeout(h); });
</script>

<Sheet open={true} {title} {onclose} z={62}>
  <form class="form" onsubmit={(e) => { e.preventDefault(); if (name.trim()) onsave(name); }}>
    <label class="field"><span>{$t('timer.tplName')}</span>
      <input class="input" dir="auto" maxlength={MAX_TEMPLATE_NAME} bind:value={name} bind:this={input} placeholder={$t('timer.tplNameHint')} />
    </label>
    <div class="form-actions">
      <button type="button" class="btn ghost" onclick={onclose}>{$t('common.cancel')}</button>
      <button class="btn" type="submit" disabled={!name.trim()}>{$t('common.save')}</button>
    </div>
  </form>
</Sheet>
