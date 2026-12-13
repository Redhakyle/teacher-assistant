<script lang="ts">
  import { t } from '../i18n';
  import { settings } from '../stores/settings';
  import { toast } from '../stores/toast';
  import Sheet from '../ui/Sheet.svelte';
  import Segmented from '../ui/Segmented.svelte';
  import Icon from '../ui/Icon.svelte';
  import { privateReport, loadPrivData } from '../export/private';
  import { runExport, type ExportFormat } from '../export/run';
  import { dmy } from '../export/report';
  import { todayISO } from '../domain/assessment';

  // Private / VIP export: one student, or every active student. Never contains High School data.
  let { open = $bindable(false), studentId, name }: { open: boolean; studentId?: string; name?: string } = $props();
  let format = $state<ExportFormat>('pdf');
  let busy = $state(false);

  async function download() {
    busy = true;
    try {
      const data = await loadPrivData(studentId);
      if (!data.students.length) return;
      const rep = privateReport(data, { tr: $t, rtl: $settings.language === 'ar', currency: $settings.currency, fmtDate: dmy, today: todayISO() });
      const file = await runExport(rep, format);
      toast($t('exp.done', { name: '\u200E' + file })); // file names read left to right
      open = false;
    } catch (e) {
      console.error(e);
      toast($t('exp.failed'));
    } finally { busy = false; }
  }
</script>

<Sheet bind:open title={$t('exp.privSheetTitle')}>
  <div class="section-private body">
    <p class="who"><Icon name="private" size={18} /> <bdi>{name ?? $t('exp.privAll')}</bdi></p>
    <p class="hint">{$t('exp.privContents')}</p>
    <Segmented label={$t('exp.format')} bind:value={format} options={[{ value: 'pdf', label: $t('exp.pdf') }, { value: 'xlsx', label: $t('exp.excel') }]} />
    <button class="btn" onclick={download} disabled={busy} aria-busy={busy}>
      <Icon name="export" size={20} />{busy ? $t('exp.working') : $t('exp.download')}
    </button>
  </div>
</Sheet>

<style>
  .body { display: flex; flex-direction: column; gap: 12px; }
  .who { display: flex; align-items: center; gap: 8px; font-weight: 700; color: var(--accent-strong); }
  .hint { color: var(--text-2); font-size: .88rem; }
  .btn { gap: 8px; }
</style>
