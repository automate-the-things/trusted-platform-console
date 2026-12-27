import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { PCRValues } from './pcr-values';

function bodyRows(): HTMLElement[] {
  const [, body] = screen.getAllByRole('rowgroup');
  return within(body).getAllByRole('row');
}

describe('PCRValues', () => {
  afterEach(cleanup);

  it('says so when there are no values', () => {
    render(<PCRValues pcrValues={{}} />);
    expect(screen.getByText('No PCR values available')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('lists the registers in numeric order with their description and value', () => {
    render(<PCRValues pcrValues={{ 10: 'aa10', 2: 'bb02', 0: 'cc00' }} />);
    const rows = bodyRows();
    expect(rows.map((r) => within(r).getAllByRole('cell')[0].textContent)).toEqual(['0', '2', '10']);
    const cells = within(rows[2]).getAllByRole('cell');
    expect(cells[1].textContent).toBe('IMA (Integrity Measurement Architecture)');
    expect(cells[2].textContent).toBe('aa10');
  });

  it('describes a register with no known use as Reserved', () => {
    render(<PCRValues pcrValues={{ 24: 'dd24' }} />);
    const cells = within(bodyRows()[0]).getAllByRole('cell');
    expect(cells[1].textContent).toBe('Reserved');
  });

  it('marks only the highlighted registers as Modified', () => {
    render(<PCRValues pcrValues={{ 0: 'a', 7: 'b', 9: 'c' }} highlightIndices={[7]} />);
    const rows = bodyRows();
    expect(within(rows[1]).getByText('Modified')).toBeTruthy();
    expect(within(rows[0]).queryByText('Modified')).toBeNull();
    expect(within(rows[2]).queryByText('Modified')).toBeNull();
  });
});
