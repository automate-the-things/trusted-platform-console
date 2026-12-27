import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { VTPMPCRDisplay } from './vtpm-pcr';

afterEach(cleanup);

const SHA = 'a'.repeat(8) + 'b'.repeat(8) + 'c'.repeat(4);

describe('VTPMPCRDisplay', () => {
  it('says so when there are no PCR values', () => {
    render(<VTPMPCRDisplay pcrValues={[]} />);
    expect(screen.getByText('No PCR values available')).toBeTruthy();
  });

  it('shows each PCR with its description and its value in groups of eight', () => {
    render(
      <VTPMPCRDisplay
        pcrValues={[
          { index: 0, value: SHA },
          { index: 7, value: '00', description: 'Custom boot state' },
          { index: 19, value: 'ff' },
        ]}
      />,
    );
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows).toHaveLength(3);
    expect(within(rows[0]).getByText('0')).toBeTruthy();
    expect(within(rows[0]).getByText('BIOS/Firmware')).toBeTruthy();
    expect(within(rows[0]).getByText('aaaaaaaa bbbbbbbb cccc')).toBeTruthy();
    expect(within(rows[1]).getByText('Custom boot state')).toBeTruthy();
    expect(within(rows[2]).getByText('PCR 19')).toBeTruthy();
    expect(within(rows[2]).getByText('ff')).toBeTruthy();
  });
});
