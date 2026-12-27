import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { KeyForm } from './key-form';

afterEach(cleanup);

const name = () => screen.getByLabelText(/Key Name/) as HTMLInputElement;
const metaKey = () => screen.getByPlaceholderText('Key') as HTMLInputElement;
const metaValue = () => screen.getByPlaceholderText('Value') as HTMLInputElement;
const add = () => screen.getByRole('button', { name: 'Add' }) as HTMLButtonElement;
const submit = () => screen.getByRole('button', { name: /Generate Key|Generating/ }) as HTMLButtonElement;

function addMetadata(key: string, value: string) {
  fireEvent.change(metaKey(), { target: { value: key } });
  fireEvent.change(metaValue(), { target: { value: value } });
  fireEvent.click(add());
}

describe('KeyForm', () => {
  it('starts with AES-256 and no metadata', () => {
    render(<KeyForm onSubmit={vi.fn()} />);
    expect(screen.getByRole('combobox', { name: /Algorithm/ }).textContent).toBe('AES-256 (Symmetric)');
    expect(screen.getByText('Symmetric encryption, best for data encryption')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
  });

  it('disables Generate Key until a name is entered', () => {
    render(<KeyForm onSubmit={vi.fn()} />);
    expect(submit().disabled).toBe(true);
    fireEvent.change(name(), { target: { value: 'orders' } });
    expect(submit().disabled).toBe(false);
  });

  it('disables the form while it is generating', () => {
    render(<KeyForm onSubmit={vi.fn()} loading />);
    expect(submit().disabled).toBe(true);
    expect(submit().textContent).toContain('Generating...');
    expect(name().disabled).toBe(true);
    expect(metaKey().disabled).toBe(true);
  });

  it('adds a metadata entry only with a key and a value, and clears the inputs', () => {
    render(<KeyForm onSubmit={vi.fn()} />);
    expect(add().disabled).toBe(true);
    fireEvent.change(metaKey(), { target: { value: 'team' } });
    expect(add().disabled).toBe(true);
    fireEvent.change(metaValue(), { target: { value: 'payments' } });
    fireEvent.click(add());
    expect(screen.getByText('team:')).toBeTruthy();
    expect(screen.getByText(/payments/)).toBeTruthy();
    expect(metaKey().value).toBe('');
    expect(metaValue().value).toBe('');
  });

  it('removes a metadata entry', () => {
    render(<KeyForm onSubmit={vi.fn()} />);
    addMetadata('team', 'payments');
    addMetadata('env', 'prod');
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove' })[0]);
    expect(screen.queryByText('team:')).toBeNull();
    expect(screen.getByText('env:')).toBeTruthy();
  });

  it('sends the name, the algorithm and the metadata', async () => {
    const onSubmit = vi.fn();
    render(<KeyForm onSubmit={onSubmit} />);
    fireEvent.change(name(), { target: { value: 'orders' } });
    addMetadata('team', 'payments');
    addMetadata('env', 'prod');
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove' })[1]);
    await act(async () => {
      fireEvent.click(submit());
    });
    expect(onSubmit).toHaveBeenCalledWith({ name: 'orders', algorithm: 'AES-256', metadata: { team: 'payments' } });
  });
});
