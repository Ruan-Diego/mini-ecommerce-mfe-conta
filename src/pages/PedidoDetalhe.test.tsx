import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { criarEventBus } from '@ruan-diego/mini-event-contracts';
import App from '../App';
import type { Pedido, StatusPedido } from '../api/pedidos';
import { descreverPagamento, linhaDoTempo } from '../linhaDoTempo';
import { INTERVALO_DA_CONSULTA_MS } from './PedidoDetalhe';

const ID = '22222222-aaaa-bbbb-cccc-dddddddddddd';

const CAMINHO: StatusPedido[] = ['AGUARDANDO_PAGAMENTO', 'PAGO', 'EM_SEPARACAO', 'ENVIADO', 'ENTREGUE'];

/** Como o servidor: uma entrada por status alcançado, uma por dia. O cancelado foi cancelado depois de pago. */
function historico(status: StatusPedido): Pedido['historico'] {
  const ate: StatusPedido[] =
    status === 'CANCELADO' ? ['AGUARDANDO_PAGAMENTO', 'PAGO', 'CANCELADO'] : CAMINHO.slice(0, CAMINHO.indexOf(status) + 1);
  return ate.map((s, i) => ({ status: s, em: `2026-10-0${i + 1}T12:00:00Z` }));
}

function pedido(status: StatusPedido, extra: Partial<Pedido> = {}): Pedido {
  return {
    id: ID,
    numero: 10482,
    status,
    historico: historico(status),
    pagamento: status === 'AGUARDANDO_PAGAMENTO' ? null : { metodo: 'CARTAO', parcelas: 3, finalCartao: '1112' },
    itens: [
      { produtoId: 'p1', nome: 'Esfera Chrome', precoUnitario: 100, quantidade: 2, subtotal: 200 },
      { produtoId: 'p2', nome: 'Cubo Fosco', precoUnitario: 50, quantidade: 12, subtotal: 600 },
    ],
    endereco: { destinatario: 'Ana Souza', cep: '40020000', logradouro: 'Rua Chile', numero: '120', complemento: 'ap. 302', bairro: 'Centro', cidade: 'Salvador', uf: 'BA' },
    frete: { codigo: 'padrao', nome: 'Padrão', valor: 19.9, prazoDias: 5 },
    subtotal: 800,
    cupom: 'MINI10',
    desconto: 80,
    total: 739.9,
    codigoRastreio: null,
    criadoEm: '2026-10-01T12:00:00Z',
    atualizadoEm: '2026-10-02T15:30:00Z',
    ...extra,
  };
}

interface Chamada {
  metodo: string;
  url: string;
}

/** Servidor falso: GET devolve o pedido; POST /cancelar responde com o que o teste mandar. */
function servidor(inicial: Pedido, aoCancelar?: () => Response) {
  const chamadas: Chamada[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const metodo = init?.method ?? 'GET';
      chamadas.push({ metodo, url });
      if (metodo === 'POST') return aoCancelar!();
      return new Response(JSON.stringify(inicial), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }),
  );
  return chamadas;
}

function renderizar(eventBus = criarEventBus(new EventTarget())) {
  render(
    <MemoryRouter initialEntries={[`/pedidos/${ID}`]}>
      <App basePath="/" getToken={async () => 'token'} eventBus={eventBus} />
    </MemoryRouter>,
  );
  return eventBus;
}

const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.unstubAllGlobals());

describe('Detalhe do pedido', () => {
  it('quem chega logo depois de pagar vê o pedido mudar para Pago sozinho', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const chamadas = servidor(pedido('AGUARDANDO_PAGAMENTO'));
      renderizar();
      await screen.findByRole('heading', { level: 1, name: 'Pedido #10482' });
      expect(screen.getAllByText('Aguardando pagamento').length).toBeGreaterThan(0);

      servidor(pedido('PAGO'));
      await act(() => vi.advanceTimersByTimeAsync(INTERVALO_DA_CONSULTA_MS));
      expect(await screen.findByText('Pedido atualizado: Pago.')).toBeInTheDocument();
      expect(screen.getByText('Cartão de crédito final 1112')).toBeInTheDocument();

      // Pago: não há mais o que esperar, a consulta para.
      const depois = servidor(pedido('PAGO'));
      await act(() => vi.advanceTimersByTimeAsync(INTERVALO_DA_CONSULTA_MS * 3));
      expect(depois).toHaveLength(0);
      expect(chamadas).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('mostra linha do tempo, itens, entrega, pagamento e valores', async () => {
    servidor(pedido('EM_SEPARACAO'));
    renderizar();

    expect(await screen.findByRole('heading', { level: 1, name: 'Pedido #10482' })).toBeInTheDocument();
    const tempo = screen.getByRole('list', { name: 'Linha do tempo do pedido' });
    const atual = within(tempo).getAllByRole('listitem').find((li) => li.getAttribute('aria-current') === 'step');
    expect(atual).toHaveTextContent('Em separação');
    expect(atual).toHaveTextContent('03/10/2026');
    expect(within(tempo).getByText('Pagamento aprovado').closest('li')).toHaveTextContent(/02\/10\/2026.* · Cartão final 1112/);
    expect(within(tempo).getByText('Enviado').closest('li')).toHaveTextContent('ainda não aconteceu');

    const itens = screen.getByRole('table', { name: 'Itens do pedido' });
    expect(within(itens).getByRole('rowheader', { name: 'Esfera Chrome' })).toBeInTheDocument();
    expect(screen.getByText(/Rua Chile, 120, ap\. 302/)).toBeInTheDocument();
    const pagamento = screen.getByRole('heading', { name: 'Pagamento' }).closest('.card') as HTMLElement;
    expect(within(pagamento).getByText('Cartão de crédito final 1112')).toBeInTheDocument();
    expect(within(pagamento).getByText(/^3× de R\$\s*246,63 sem juros$/)).toBeInTheDocument();
    expect(screen.getByText('Desconto (MINI10)').nextSibling).toHaveTextContent(/− R\$\s*80,00/);
    expect(screen.getByText('Total').nextSibling).toHaveTextContent(/739,90/);
  });

  it('mostra o código de rastreio quando existe', async () => {
    servidor(pedido('ENVIADO', { codigoRastreio: 'BR123456789' }));
    renderizar();
    expect(await screen.findByText('BR123456789')).toBeInTheDocument();
  });

  it.each([
    ['AGUARDANDO_PAGAMENTO', true],
    ['PAGO', true],
    ['EM_SEPARACAO', false],
    ['ENVIADO', false],
    ['ENTREGUE', false],
    ['CANCELADO', false],
  ] as const)('botão Cancelar com o pedido %s: %s', async (status, aparece) => {
    servidor(pedido(status));
    renderizar();
    await screen.findByRole('heading', { level: 1 });
    expect(!!screen.queryByRole('button', { name: 'Cancelar pedido' })).toBe(aparece);
  });

  it('cancela depois de confirmar no modal e passa a mostrar Cancelado, sem o botão', async () => {
    const chamadas = servidor(pedido('PAGO'), () => json(pedido('CANCELADO')));
    renderizar();

    await userEvent.click(await screen.findByRole('button', { name: 'Cancelar pedido' }));
    const modal = screen.getByRole('dialog', { name: 'Cancelar este pedido?' });
    expect(modal).toHaveTextContent(/O pedido #10482 será cancelado e o valor de R\$\s*739,90 será estornado no cartão final 1112/);
    expect(chamadas.some((c) => c.metodo === 'POST')).toBe(false);

    await userEvent.click(within(modal).getByRole('button', { name: 'Sim, cancelar pedido' }));

    expect(await screen.findByText('Cancelado', { selector: '.pill' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancelar pedido' })).not.toBeInTheDocument();
    const posts = chamadas.filter((c) => c.metodo === 'POST');
    expect(posts).toHaveLength(1);
    expect(posts[0].url).toMatch(new RegExp(`/pedidos/pedidos/${ID}/cancelar$`));
  });

  it('"Manter pedido" fecha o modal sem chamar o servidor', async () => {
    const chamadas = servidor(pedido('AGUARDANDO_PAGAMENTO'));
    renderizar();

    await userEvent.click(await screen.findByRole('button', { name: 'Cancelar pedido' }));
    await userEvent.click(screen.getByRole('button', { name: 'Manter pedido' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(chamadas.some((c) => c.metodo === 'POST')).toBe(false);
  });

  it('cancelamento recusado (422) mostra o motivo no modal e mantém o pedido', async () => {
    servidor(pedido('PAGO'), () => json({ detail: 'transição de ENVIADO para CANCELADO não é permitida' }, 422));
    renderizar();

    await userEvent.click(await screen.findByRole('button', { name: 'Cancelar pedido' }));
    await userEvent.click(screen.getByRole('button', { name: 'Sim, cancelar pedido' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('transição de ENVIADO para CANCELADO não é permitida');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByText('Pago', { selector: '.pill' })).toBeInTheDocument();
  });

  it('Comprar novamente emite carrinho:adicionar-item por item, no máximo 10 por item', async () => {
    servidor(pedido('ENTREGUE'));
    const bus = criarEventBus(new EventTarget());
    const vistos: { produtoId: string; quantidade: number }[] = [];
    bus.on('carrinho:adicionar-item', (p) => vistos.push(p));
    renderizar(bus);

    await userEvent.click(await screen.findByRole('button', { name: 'Comprar novamente' }));

    expect(vistos).toEqual([
      { produtoId: 'p1', quantidade: 2 },
      { produtoId: 'p2', quantidade: 10 },
    ]);
  });

  it('pedido de outro cliente (404) mostra "não encontrado"', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ detail: 'pedido não encontrado' }, 404)));
    renderizar();
    expect(await screen.findByText('Pedido não encontrado.')).toBeInTheDocument();
  });

  it('o link Meus pedidos volta para a lista', async () => {
    servidor(pedido('PAGO'));
    renderizar();
    expect(await screen.findByRole('link', { name: /Meus pedidos/ })).toHaveAttribute('href', '/pedidos');
  });
});

describe('descreverPagamento', () => {
  it.each([
    ['sem pagamento', pedido('AGUARDANDO_PAGAMENTO'), ['Aguardando pagamento']],
    ['Pix', pedido('PAGO', { pagamento: { metodo: 'PIX', parcelas: 1, finalCartao: null } }), ['Pix']],
    ['cartão à vista', pedido('PAGO', { pagamento: { metodo: 'CARTAO', parcelas: 1, finalCartao: '4242' } }), ['Cartão de crédito final 4242', 'À vista']],
    ['cancelado sem pagar', pedido('CANCELADO', { pagamento: null }), ['Pedido cancelado antes do pagamento.']],
  ])('%s', (_, p, esperado) => {
    expect(descreverPagamento(p)).toEqual(esperado);
  });
});

describe('linhaDoTempo', () => {
  it('cancelado mostra só o que aconteceu, com a data de cada etapa', () => {
    expect(linhaDoTempo(pedido('CANCELADO')).map((e) => [e.rotulo, e.situacao, e.quando])).toEqual([
      ['Pedido criado', 'feita', '2026-10-01T12:00:00Z'],
      ['Pagamento aprovado', 'feita', '2026-10-02T12:00:00Z'],
      ['Cancelado', 'atual', '2026-10-03T12:00:00Z'],
    ]);
    const semPagar = pedido('CANCELADO', {
      pagamento: null,
      historico: [{ status: 'AGUARDANDO_PAGAMENTO', em: '2026-10-01T12:00:00Z' }, { status: 'CANCELADO', em: '2026-10-01T12:30:00Z' }],
    });
    expect(linhaDoTempo(semPagar).map((e) => e.rotulo)).toEqual(['Pedido criado', 'Cancelado']);
  });

  it('etapa sem registro no histórico fica sem data, em vez de uma inventada', () => {
    const antigo = pedido('ENVIADO', { historico: [{ status: 'ENVIADO', em: '2026-10-04T12:00:00Z' }] });
    expect(linhaDoTempo(antigo).map((e) => e.quando)).toEqual(['2026-10-01T12:00:00Z', null, null, '2026-10-04T12:00:00Z', null]);
  });

  it('entregue deixa as 4 primeiras feitas e a última atual', () => {
    expect(linhaDoTempo(pedido('ENTREGUE')).map((e) => e.situacao)).toEqual(['feita', 'feita', 'feita', 'feita', 'atual']);
  });
});
