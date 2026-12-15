import { createContext, useContext, type ReactNode } from 'react';
import { criarEventBus, type EventBus } from '@ruan-diego/mini-event-contracts';
import type { ObterToken } from './api/http';

interface Conta {
  /** Onde o shell montou este MFE ("/conta"; "/" no modo standalone). */
  basePath: string;
  /** Token do shell (props.getToken): null enquanto não há login. */
  getToken: ObterToken;
  eventBus: EventBus;
}

const Contexto = createContext<Conta>({ basePath: '/', getToken: async () => null, eventBus: criarEventBus() });

/** Entrega às telas o que o shell passou ao ./App, sem repassar props tela a tela. */
export function ContaProvider({ basePath, getToken, eventBus, children }: Conta & { children: ReactNode }) {
  return <Contexto.Provider value={{ basePath, getToken, eventBus }}>{children}</Contexto.Provider>;
}

export const useConta = () => useContext(Contexto);

/**
 * Monta o endereço de uma tela deste MFE: caminho() é a primeira tela e caminho('pedidos') a lista. É absoluto de
 * propósito: o shell monta o MFE numa rota "/conta/*", e ali um link relativo numa rota de layout parte da URL atual
 * ("pedidos" dentro de /conta/pedidos viraria /conta/pedidos/pedidos).
 */
export function useCaminho() {
  const base = useConta().basePath.replace(/\/+$/, '');
  return (tela = '') => (tela ? `${base}/${tela}` : base || '/');
}
