import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { IssueCertForm } from './issue-cert-form';

afterEach(cleanup);

const subject = () => screen.getByLabelText(/^Subject/) as HTMLInputElement;
const validity = () => screen.getByLabelText(/Validity Period/) as HTMLInputElement;
const submit = () => screen.getByRole('button', { name: /Issue Certificate|Issuing/ }) as HTMLButtonElement;

describe('IssueCertForm', () => {
  it('starts with a leaf certificate, RSA 2048 and a year of validity', () => {
    render(<IssueCertForm onSubmit={vi.fn()} />);
    expect(subject().value).toBe('');
    expect(validity().value).toBe('365');
    expect(screen.getByRole('combobox', { name: /Certificate Type/ }).textContent).toBe('Leaf Certificate');
    expect(screen.getByRole('combobox', { name: /Key Algorithm/ }).textContent).toBe('RSA 2048-bit');
  });

  it('disables Issue Certificate until a subject is entered', () => {
    render(<IssueCertForm onSubmit={vi.fn()} />);
    expect(submit().disabled).toBe(true);
    fireEvent.change(subject(), { target: { value: 'CN=leaf.example' } });
    expect(submit().disabled).toBe(false);
  });

  it('disables the form while it is issuing', () => {
    render(<IssueCertForm onSubmit={vi.fn()} loading />);
    expect(submit().disabled).toBe(true);
    expect(submit().textContent).toContain('Issuing...');
    expect(subject().disabled).toBe(true);
    expect(validity().disabled).toBe(true);
  });

  it('sends the subject, the type, the validity and the algorithm', async () => {
    const onSubmit = vi.fn();
    render(<IssueCertForm onSubmit={onSubmit} />);
    fireEvent.change(subject(), { target: { value: 'CN=leaf.example' } });
    fireEvent.change(validity(), { target: { value: '90' } });
    await act(async () => {
      fireEvent.click(submit());
    });
    expect(onSubmit).toHaveBeenCalledWith({
      subject: 'CN=leaf.example',
      type: 'leaf',
      validityDays: 90,
      keyAlgorithm: 'RSA-2048',
    });
  });
});
