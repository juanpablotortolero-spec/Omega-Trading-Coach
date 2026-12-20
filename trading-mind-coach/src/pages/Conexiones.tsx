import { useEffect, useState } from 'react';
import ConexionesInfoModal from '../components/ConexionesInfoModal';
import FundingAccountCard from '../components/FundingAccountCard';
import FundingHistoryModal from '../components/FundingHistoryModal';
import { useAuth } from '../contexts/AuthContext';
import {
  createFundingAccount,
  deleteFundingAccount,
  getFundingAccounts,
  updateFundingAccountBalance,
  type FundingAccount,
  type FundingAccountType,
  type FundingDrawdownType,
} from '../lib/api';
import { validateFundingAccountInput } from '../lib/fundingRules';

const accountTypeOptions: FundingAccountType[] = ['EVAL', 'PA'];
const drawdownTypeOptions: FundingDrawdownType[] = ['EOD', 'TRAILING', 'DAILY'];

function Conexiones() {
  const { user } = useAuth();

  const [accounts, setAccounts] = useState<FundingAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [accountName, setAccountName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountType, setAccountType] = useState<FundingAccountType>('PA');
  const [drawdownType, setDrawdownType] = useState<FundingDrawdownType>('EOD');
  const [startingBalance, setStartingBalance] = useState('');
  const [profitTarget, setProfitTarget] = useState('');
  const [drawdownLimit, setDrawdownLimit] = useState('');
  const [dailyLossLimit, setDailyLossLimit] = useState('');
  const [creating, setCreating] = useState(false);

  const loadAccounts = () => {
    if (!user) return;
    getFundingAccounts(user.id)
      .then(setAccounts)
      .catch((err) => setError(err instanceof Error ? err.message : 'No se pudieron cargar las cuentas.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadAccounts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const resetForm = () => {
    setAccountName('');
    setAccountNumber('');
    setAccountType('PA');
    setDrawdownType('EOD');
    setStartingBalance('');
    setProfitTarget('');
    setDrawdownLimit('');
    setDailyLossLimit('');
  };

  const handleCreate = async () => {
    if (!user) return;
    const validation = validateFundingAccountInput({
      accountName,
      startingBalance,
      profitTarget,
      drawdownLimit,
      dailyLossLimit,
    });
    if (!validation.ok) {
      setError(validation.error);
      return;
    }

    setCreating(true);
    setError(null);
    try {
      const account = await createFundingAccount(user.id, {
        ...validation.value,
        accountType,
        accountNumber: accountNumber.trim() || null,
        drawdownType,
      });
      setAccounts((current) => [account, ...current]);
      resetForm();
      setFormOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear la cuenta.');
    } finally {
      setCreating(false);
    }
  };

  const handleUpdateBalance = async (accountId: string, newBalance: number) => {
    if (!user) return;
    await updateFundingAccountBalance(user.id, accountId, newBalance);
    setAccounts((current) =>
      current.map((account) => (account.id === accountId ? { ...account, currentBalance: newBalance } : account)),
    );
  };

  const handleDelete = async (accountId: string) => {
    if (!user) return;
    try {
      await deleteFundingAccount(user.id, accountId);
      setAccounts((current) => current.filter((account) => account.id !== accountId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar la cuenta.');
    }
  };

  return (
    <>
      <header className="topbar panel">
        <button
          type="button"
          className="info-btn"
          onClick={() => setInfoOpen(true)}
          aria-label="Cómo funciona Conexiones"
        >
          ℹ
        </button>
        <div>
          <p className="eyebrow">Gestión de capital</p>
          <h2>Gestor de Cuentas de Fondeo</h2>
          <p className="page-description">
            Lleva el registro de tus cuentas activas — balance, meta de profit y límite de drawdown, todo en un solo
            lugar.
          </p>
        </div>
        <div className="funding-header-actions">
          <button type="button" className="ghost-btn btn-sm" onClick={() => setHistoryOpen(true)}>
            Historial
          </button>
          <button type="button" className="primary-btn btn-sm" onClick={() => setFormOpen((open) => !open)}>
            {formOpen ? 'Cancelar' : '+ Añadir Nueva Cuenta'}
          </button>
        </div>
      </header>

      {formOpen && (
        <section className="panel plan-section funding-form">
          <div className="field-grid-2">
            <label className="auth-field">
              <span className="eyebrow">Nombre de la cuenta</span>
              <input
                type="text"
                value={accountName}
                onChange={(event) => setAccountName(event.target.value)}
                placeholder="Ej. LUCIDPRO 50K"
              />
            </label>
            <label className="auth-field">
              <span className="eyebrow">Número de cuenta (opcional)</span>
              <input
                type="text"
                value={accountNumber}
                onChange={(event) => setAccountNumber(event.target.value)}
                placeholder="Ej. 123456"
              />
            </label>
            {/* div y no label: un label alrededor de varios botones le daba al
                primero el nombre «Tipo de cuenta …» en el lector de pantalla. */}
            <div className="auth-field" role="group" aria-label="Tipo de cuenta">
              <span className="eyebrow">Tipo de cuenta</span>
              <div className="pill-row">
                {accountTypeOptions.map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={`pill-btn gold small ${accountType === option ? 'active' : ''}`}
                    onClick={() => setAccountType(option)}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>
            {/* div y no label: un label alrededor de varios botones le daba al
                primero el nombre «Tipo de límite …» en el lector de pantalla. */}
            <div className="auth-field" role="group" aria-label="Tipo de límite">
              <span className="eyebrow">Tipo de límite</span>
              <div className="pill-row">
                {drawdownTypeOptions.map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={`pill-btn gold small ${drawdownType === option ? 'active' : ''}`}
                    onClick={() => setDrawdownType(option)}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>
            <label className="auth-field">
              <span className="eyebrow">Balance inicial</span>
              <input
                type="number"
                value={startingBalance}
                onChange={(event) => setStartingBalance(event.target.value)}
                placeholder="50000"
              />
            </label>
            <label className="auth-field">
              <span className="eyebrow">Meta a alcanzar (Profit Target)</span>
              <input
                type="number"
                value={profitTarget}
                onChange={(event) => setProfitTarget(event.target.value)}
                placeholder="53000"
              />
            </label>
            <label className="auth-field">
              <span className="eyebrow">Límite de pérdida (MLL)</span>
              <input
                type="number"
                value={drawdownLimit}
                onChange={(event) => setDrawdownLimit(event.target.value)}
                placeholder="47000"
              />
            </label>
            <label className="auth-field">
              <span className="eyebrow">Daily Loss Limit (opcional)</span>
              <input
                type="number"
                value={dailyLossLimit}
                onChange={(event) => setDailyLossLimit(event.target.value)}
                placeholder="1000"
              />
            </label>
          </div>
          <button type="button" className="primary-btn btn-sm" onClick={handleCreate} disabled={creating}>
            {creating ? 'Creando…' : 'Crear cuenta'}
          </button>
        </section>
      )}

      {error && <p className="hint-text">{error}</p>}

      {loading ? (
        <div className="skeleton skeleton-text" />
      ) : accounts.length === 0 ? (
        <div className="empty-state">
          <span className="empty-icon" />
          <h3>Aún no registras cuentas de fondeo</h3>
          <p>Agrega tu primera cuenta para llevar el seguimiento de tu progreso hacia la meta.</p>
        </div>
      ) : (
        <div className="funding-accounts-grid">
          {accounts.map((account) => (
            <FundingAccountCard
              key={account.id}
              account={account}
              onUpdateBalance={(newBalance) => handleUpdateBalance(account.id, newBalance)}
              onDelete={() => handleDelete(account.id)}
            />
          ))}
        </div>
      )}

      {user && (
        <FundingHistoryModal
          open={historyOpen}
          onClose={() => setHistoryOpen(false)}
          userId={user.id}
          accounts={accounts}
        />
      )}

      <ConexionesInfoModal open={infoOpen} onClose={() => setInfoOpen(false)} />
    </>
  );
}

export default Conexiones;
