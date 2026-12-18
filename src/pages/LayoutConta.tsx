import { NavLink, Outlet } from 'react-router-dom';
import { useCaminho } from '../contexto';

/**
 * Rota de layout das telas da conta: navegação lateral (Minha conta, Meus pedidos) e a tela da vez no <Outlet>.
 * Sair fica no header do shell, que é o dono do login.
 */
export function LayoutConta() {
  const caminho = useCaminho();
  const classe = ({ isActive }: { isActive: boolean }) => (isActive ? 'on' : undefined);
  return (
    <section className="wrap conta">
      <nav aria-label="Conta" className="side conta-nav">
        <NavLink to={caminho()} end className={classe}>
          Minha conta
        </NavLink>
        <NavLink to={caminho('pedidos')} end className={classe}>
          Meus pedidos
        </NavLink>
      </nav>
      <div className="conta-conteudo">
        <Outlet />
      </div>
    </section>
  );
}
