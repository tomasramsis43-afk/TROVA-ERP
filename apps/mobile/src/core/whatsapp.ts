/**
 * WhatsApp reminders sent from the technician's own phone: a wa.me link with the message already written.
 * Nothing is sent by the system; the technician reviews the message in WhatsApp and presses send.
 */

/** International digits for an Egyptian mobile number (01xxxxxxxxx, +201…, 00201…), or null when it is not one. */
export function egyptMobile(phone: string | null | undefined): string | null {
  let d = String(phone ?? '').replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('20')) d = d.slice(2);
  if (d.startsWith('0')) d = d.slice(1);
  return /^1[0125]\d{8}$/.test(d) ? `20${d}` : null;
}

export function whatsappLink(phone: string | null | undefined, text: string): string | null {
  const to = egyptMobile(phone);
  return to ? `https://wa.me/${to}?text=${encodeURIComponent(text)}` : null;
}

export function installmentReminder(p: { name: string; contractNo: number; amount: string; dueDate: string; overdue: boolean }): string {
  return p.overdue
    ? `أهلاً ${p.name}، بنفكّر حضرتك إن قسط العقد رقم ${p.contractNo} بقيمة ${p.amount} جنيه كان مستحق يوم ${p.dueDate} ولسه ما اتدفعش. نعدّي عليك إمتى؟`
    : `أهلاً ${p.name}، بنفكّر حضرتك إن قسط العقد رقم ${p.contractNo} بقيمة ${p.amount} جنيه مستحق يوم ${p.dueDate}. شكراً لحضرتك.`;
}

export function cartridgeReminder(p: { name: string; stages: string[]; dueDate: string }): string {
  return `أهلاً ${p.name}، معاد تغيير شمع الفلتر (${p.stages.join('، ')}) يوم ${p.dueDate}. نحدد معاد الزيارة إمتى يناسب حضرتك؟`;
}
