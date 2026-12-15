import type { Pedido, StatusPedido } from './api/pedidos';
import { formatarMoeda } from './pedidosLista';

export interface Etapa {
  status: StatusPedido;
  rotulo: string;
  situacao: 'feita' | 'atual' | 'pendente';
  /** Quando o pedido entrou nesta etapa (do histórico do pedido-service); nulo se ainda não aconteceu. */
  quando: string | null;
  /** Complemento da etapa: com que cartão foi pago, o que falta... */
  detalhe?: string;
}

const CAMINHO: { status: StatusPedido; rotulo: string }[] = [
  { status: 'AGUARDANDO_PAGAMENTO', rotulo: 'Pedido criado' },
  { status: 'PAGO', rotulo: 'Pagamento aprovado' },
  { status: 'EM_SEPARACAO', rotulo: 'Em separação' },
  { status: 'ENVIADO', rotulo: 'Enviado' },
  { status: 'ENTREGUE', rotulo: 'Entregue' },
];

/** Só nestes status o servidor aceita cancelar (as demais transições dão 422). */
export const PODE_CANCELAR: ReadonlySet<StatusPedido> = new Set(['AGUARDANDO_PAGAMENTO', 'PAGO']);

/**
 * Linha do tempo com as datas do `historico` do pedido. O caminho feliz tem 5 etapas, e as que faltam aparecem como
 * pendentes. Pedido cancelado mostra só o que de fato aconteceu: até onde ele chegou e o cancelamento.
 */
export function linhaDoTempo(pedido: Pedido): Etapa[] {
  const registrado = (status: StatusPedido) => pedido.historico.find((m) => m.status === status)?.em ?? null;
  const quando = (status: StatusPedido) => registrado(status) ?? (status === 'AGUARDANDO_PAGAMENTO' ? pedido.criadoEm : null);
  const detalhe = (status: StatusPedido, pendente: boolean) => {
    if (status === 'PAGO') return meioDePagamento(pedido);
    if (status === 'ENVIADO' && pendente) return 'O código de rastreio aparece aqui';
    return undefined;
  };

  if (pedido.status === 'CANCELADO') {
    return [
      ...CAMINHO.filter((e) => quando(e.status)).map(
        (e): Etapa => ({ ...e, situacao: 'feita', quando: quando(e.status), detalhe: detalhe(e.status, false) }),
      ),
      { status: 'CANCELADO', rotulo: 'Cancelado', situacao: 'atual', quando: quando('CANCELADO') ?? pedido.atualizadoEm },
    ];
  }

  const atual = CAMINHO.findIndex((e) => e.status === pedido.status);
  return CAMINHO.map((etapa, i) => ({
    ...etapa,
    situacao: i < atual ? 'feita' : i === atual ? 'atual' : 'pendente',
    quando: i > atual ? null : quando(etapa.status),
    detalhe: detalhe(etapa.status, i > atual),
  }));
}

/** "Pix" ou "Cartão final 1112". */
function meioDePagamento({ pagamento }: Pedido): string | undefined {
  if (!pagamento) return undefined;
  if (pagamento.metodo === 'PIX') return 'Pix';
  return pagamento.finalCartao ? `Cartão final ${pagamento.finalCartao}` : 'Cartão';
}

/** O pagamento em palavras do cliente, uma frase por linha. Os dados vêm no próprio pedido. */
export function descreverPagamento(pedido: Pedido): string[] {
  const { pagamento, status, total } = pedido;
  if (!pagamento) return [status === 'CANCELADO' ? 'Pedido cancelado antes do pagamento.' : 'Aguardando pagamento'];
  const linhas = [pagamento.metodo === 'PIX' ? 'Pix' : `Cartão de crédito${pagamento.finalCartao ? ` final ${pagamento.finalCartao}` : ''}`];
  if (pagamento.metodo === 'CARTAO') {
    linhas.push(pagamento.parcelas > 1 ? `${pagamento.parcelas}× de ${formatarMoeda(total / pagamento.parcelas)} sem juros` : 'À vista');
  }
  if (status === 'CANCELADO') linhas.push('O valor pago é estornado.');
  return linhas;
}
