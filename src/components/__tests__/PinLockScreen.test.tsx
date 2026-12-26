import { StrictMode } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PinLockScreen } from '../PinLockScreen';
import { FinanceProvider } from '../../store/financeStore';
import { enablePinLock, setPasskeyOnPinMeta } from '../../security/pinLock';
import { __setPbkdf2IterationsForTest, encryptJson } from '../../security/crypto';

async function seedLockedVaultWithPasskey() {
  await enablePinLock('123456');
  const wrappedPin = await encryptJson({ pin: '123456' }, '123456');
  setPasskeyOnPinMeta({
    enabled: true,
    credentialId: 'AQID',
    prfSalt: 'AAAA',
    wrappedPin,
    autoPrompt: true,
    createdAt: '2026-12-26T00:00:00Z',
  });
}

function setVisibilityState(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => state,
  });
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('PinLockScreen passkey auto-prompt', () => {
  const origIsSecureContext = window.isSecureContext;
  const origPublicKeyCredential = window.PublicKeyCredential;
  const origCredentials = navigator.credentials;

  beforeEach(async () => {
    localStorage.clear();
    __setPbkdf2IterationsForTest(1000);
    setVisibilityState('visible');
    Object.defineProperty(window, 'isSecureContext', {
      configurable: true,
      value: true,
    });
    Object.defineProperty(window, 'PublicKeyCredential', {
      configurable: true,
      value: function MockPublicKeyCredential() {},
    });
    await seedLockedVaultWithPasskey();
  });

  afterEach(() => {
    Object.defineProperty(window, 'isSecureContext', {
      configurable: true,
      value: origIsSecureContext,
    });
    Object.defineProperty(window, 'PublicKeyCredential', {
      configurable: true,
      value: origPublicKeyCredential,
    });
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: origCredentials,
    });
    localStorage.clear();
    __setPbkdf2IterationsForTest(null);
    vi.restoreAllMocks();
  });

  it('renders one passkey button and auto-prompts only once per lock episode across visibility changes', async () => {
    const signals: Array<AbortSignal | undefined> = [];
    const getMock = vi.fn((opts?: CredentialRequestOptions) => {
      signals.push(opts?.signal);
      return new Promise<never>((_resolve, reject) => {
        const signal = opts?.signal;
        if (signal?.aborted) {
          reject(new DOMException('Aborted', 'AbortError'));
          return;
        }
        signal?.addEventListener(
          'abort',
          () => reject(new DOMException('Aborted', 'AbortError')),
          { once: true },
        );
      });
    });
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: { create: vi.fn(), get: getMock },
    });

    render(
      <FinanceProvider>
        <PinLockScreen />
      </FinanceProvider>,
    );

    expect(
      screen.getAllByRole('button', {
        name: /Unlock vault with Face ID or Passkey/i,
      }),
    ).toHaveLength(1);

    await waitFor(() => expect(getMock).toHaveBeenCalledTimes(1));
    expect(signals[0]?.aborted).toBe(false);

    await act(async () => {
      setVisibilityState('hidden');
    });
    expect(signals[0]?.aborted).toBe(true);

    await act(async () => {
      setVisibilityState('visible');
    });
    await new Promise((resolve) => setTimeout(resolve, 300));

    expect(getMock).toHaveBeenCalledTimes(1);
  });

  it('still allows a deliberate manual passkey tap after the auto-prompt is dismissed', async () => {
    const getMock = vi
      .fn()
      .mockRejectedValueOnce(new DOMException('Not allowed', 'NotAllowedError'))
      .mockRejectedValueOnce(new DOMException('Not allowed', 'NotAllowedError'));
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: { create: vi.fn(), get: getMock },
    });

    render(
      <FinanceProvider>
        <PinLockScreen />
      </FinanceProvider>,
    );

    await waitFor(() => expect(getMock).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByText(/Tap "Unlock with Face ID" or enter your 6-digit PIN/i)).toBeInTheDocument(),
    );

    fireEvent.click(
      screen.getByRole('button', {
        name: /Unlock vault with Face ID or Passkey/i,
      }),
    );
    await waitFor(() => expect(getMock).toHaveBeenCalledTimes(2));
  });

  it('still prompts only once after a StrictMode development double-mount', async () => {
    const getMock = vi.fn().mockRejectedValue(new DOMException('Not allowed', 'NotAllowedError'));
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: { create: vi.fn(), get: getMock },
    });

    render(
      <StrictMode>
        <FinanceProvider>
          <PinLockScreen />
        </FinanceProvider>
      </StrictMode>,
    );

    await new Promise((resolve) => setTimeout(resolve, 350));
    expect(getMock).toHaveBeenCalledTimes(1);
    expect(
      screen.getAllByRole('button', {
        name: /Unlock vault with Face ID or Passkey/i,
      }),
    ).toHaveLength(1);
  });

  it('aborts the pending auto-prompt when the user types a PIN', async () => {
    const signals: Array<AbortSignal | undefined> = [];
    const getMock = vi.fn((opts?: CredentialRequestOptions) => {
      signals.push(opts?.signal);
      return new Promise<never>((_resolve, reject) => {
        opts?.signal?.addEventListener(
          'abort',
          () => reject(new DOMException('Aborted', 'AbortError')),
          { once: true },
        );
      });
    });
    Object.defineProperty(navigator, 'credentials', {
      configurable: true,
      value: { create: vi.fn(), get: getMock },
    });

    render(
      <FinanceProvider>
        <PinLockScreen />
      </FinanceProvider>,
    );

    await waitFor(() => expect(getMock).toHaveBeenCalledTimes(1));
    fireEvent.change(screen.getByLabelText('Enter vault PIN'), {
      target: { value: '1' },
    });
    expect(signals[0]?.aborted).toBe(true);

    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(getMock).toHaveBeenCalledTimes(1);
  });
});
