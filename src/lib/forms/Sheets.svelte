<script lang="ts">
  import { sheet } from '../stores/sheets';
  import ClassSheet from './ClassSheet.svelte';
  import StudentSheet from './StudentSheet.svelte';
  import ImportSheet from './ImportSheet.svelte';
  import GroupsSheet from './GroupsSheet.svelte';
  import SemesterSheet from './SemesterSheet.svelte';
  import GradeItemSheet from './GradeItemSheet.svelte';
  import SlotSheet from './SlotSheet.svelte';
  import CalendarSheet from './CalendarSheet.svelte';
  import PrivateStudentSheet from './PrivateStudentSheet.svelte';
  import PrivateSessionSheet from './PrivateSessionSheet.svelte';
  import PrivatePaymentSheet from './PrivatePaymentSheet.svelte';
  import SessionSheet from './SessionSheet.svelte';
</script>

{#if $sheet?.kind === 'class'}{#key $sheet}<ClassSheet id={$sheet.id} />{/key}
{:else if $sheet?.kind === 'student'}{#key $sheet}<StudentSheet id={$sheet.id} classId={$sheet.classId} />{/key}
{:else if $sheet?.kind === 'import'}<ImportSheet classId={$sheet.classId} />
{:else if $sheet?.kind === 'groups'}<GroupsSheet classId={$sheet.classId} />
{:else if $sheet?.kind === 'semester'}<SemesterSheet />
{:else if $sheet?.kind === 'gradeItem'}{#key $sheet}<GradeItemSheet classId={$sheet.classId} id={$sheet.id} type={$sheet.type} />{/key}
{:else if $sheet?.kind === 'slot'}{#key $sheet}<SlotSheet id={$sheet.id} day={$sheet.day} />{/key}
{:else if $sheet?.kind === 'calendar'}{#key $sheet}<CalendarSheet id={$sheet.id} date={$sheet.date} />{/key}
{:else if $sheet?.kind === 'privStudent'}{#key $sheet}<PrivateStudentSheet id={$sheet.id} fromClass={$sheet.fromClass} />{/key}
{:else if $sheet?.kind === 'privSession'}{#key $sheet}<PrivateSessionSheet id={$sheet.id} studentId={$sheet.studentId} />{/key}
{:else if $sheet?.kind === 'privPayment'}{#key $sheet}<PrivatePaymentSheet id={$sheet.id} studentId={$sheet.studentId} />{/key}
{:else if $sheet?.kind === 'session'}{#key $sheet}<SessionSheet id={$sheet.id} classId={$sheet.classId} weekday={$sheet.weekday} date={$sheet.date} occ={$sheet.occ} scope={$sheet.scope} />{/key}{/if}
