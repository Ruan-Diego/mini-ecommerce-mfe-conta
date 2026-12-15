/**
 * Pedidos do cliente logado no pedido-service (o único serviço deste MFE). O dono é sempre o `sub` do token:
 * pedido de outro cliente responde 404.
 */
import { chamar, type ObterToken } from './http';

export type StatusPedido = 'AGUARDANDO_PAGAMENTO' | 'PAGO' | 'EM_SEPARACAO' | 'ENVIADO' | 'ENTREGUE' | 'CANCELADO';

export interface ItemPedido {
  produtoId: string;
  nome: string;
  precoUnitario: number;
  quantidade: number;
  subtotal: number;
}

export interface EnderecoEntrega {
  destinatario: string;
  cep: string;
  logradouro: string;
  numero: string;
  complemento: string | null;
  bairro: string;
  cidade: string;
  uf: string;
}

/** Uma mudança de status, na ordem em que aconteceu. */
export interface MudancaDeStatus {
  status: StatusPedido;
  em: string;
}

/** Como o pedido foi pago; nulo até o pagamento ser aprovado. */
export interface PagamentoDoPedido {
  metodo: 'CARTAO' | 'PIX';
  parcelas: number;
  finalCartao: string | null;
}

export interface Pedido {
  id: string;
  /** Número que o cliente vê (#10482); o `id` é o que vai na URL. */
  numero: number;
  status: StatusPedido;
  historico: MudancaDeStatus[];
  itens: ItemPedido[];
  endereco: EnderecoEntrega;
  frete: { codigo: string; nome: string; valor: number; prazoDias: number };
  subtotal: number;
  cupom: string | null;
  desconto: number;
  total: number;
  pagamento: PagamentoDoPedido | null;
  /** Preenchido quando o pedido é enviado. */
  codigoRastreio: string | null;
  criadoEm: string;
  atualizadoEm: string;
}

/** `GET /pedidos/meus`: do mais recente para o mais antigo. */
export const meusPedidos = (obterToken: ObterToken, sinal?: AbortSignal) =>
  chamar<Pedido[]>('GET', '/pedidos/pedidos/meus', obterToken, sinal);

export const obterPedido = (obterToken: ObterToken, id: string, sinal?: AbortSignal) =>
  chamar<Pedido>('GET', `/pedidos/pedidos/${encodeURIComponent(id)}`, obterToken, sinal);

/** O servidor recusa (422) se o status não permite cancelar; o motivo vem na mensagem do erro. */
export const cancelarPedido = (obterToken: ObterToken, id: string) =>
  chamar<Pedido>('POST', `/pedidos/pedidos/${encodeURIComponent(id)}/cancelar`, obterToken);
