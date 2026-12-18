import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import App from './App';
import { criarEventBus } from '@ruan-diego/mini-event-contracts';

/** Como o shell monta o MFE: numa rota "/conta/*", com o basePath correspondente. */
function noShell(rota: string) {
  return render(
    <MemoryRouter initialEntries={[rota]}>
      <Routes>
        <Route path="/conta/*" element={<App basePath="/conta" getToken={async () => 'token'} eventBus={criarEventBus(new EventTarget())} />} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('mfe-conta', () => {
  it('o menu lateral funciona em todas as telas, montado pelo shell em /conta', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('[]', { status: 200, headers: { 'Content-Type': 'application/json' } })));
    noShell('/conta/pedidos');
    const menu = within(screen.getByRole('navigation', { name: 'Conta' }));
    const conta = menu.getByRole('link', { name: 'Minha conta' });
    const pedidos = menu.getByRole('link', { name: 'Meus pedidos' });
    expect([conta, pedidos].map((l) => l.getAttribute('href'))).toEqual(['/conta', '/conta/pedidos']);
    expect(pedidos).toHaveAttribute('aria-current', 'page');
    expect(conta).not.toHaveAttribute('aria-current');

    await userEvent.click(conta);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Minha conta');
    expect(conta).toHaveAttribute('aria-current', 'page');
  });

  it('renderiza a primeira tela a partir do basePath', () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <App basePath="/" getToken={async () => null} eventBus={criarEventBus(new EventTarget())} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Minha conta');
  });
});
