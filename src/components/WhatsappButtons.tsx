import { useStore } from '../context/StoreContext';
import { formatPhone } from '../lib/format';
import { whatsappLink } from '../lib/whatsapp';

/** Dois botões, um por atendente. Abre o WhatsApp com a mensagem pronta; o cliente toca em enviar. */
export function WhatsappButtons({ message }: { message: string }) {
  const { settings } = useStore();
  const agents = [
    { label: settings.whatsapp_1_label, number: settings.whatsapp_1_number },
    { label: settings.whatsapp_2_label, number: settings.whatsapp_2_number },
  ].filter((a) => a.number);

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {agents.map((a) => (
        <a
          key={a.number}
          href={whatsappLink(a.number, message)}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-whatsapp flex-col !gap-0 py-3 leading-tight"
        >
          <span>{a.label}</span>
          <span className="font-sans text-xs font-medium normal-case opacity-90">{formatPhone(a.number)}</span>
        </a>
      ))}
    </div>
  );
}
