import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { SDNTopology } from './sdn-topology';

const EMPTY = 'No topology data available';

afterEach(cleanup);

describe('SDNTopology', () => {
  it('shows each node by name and type', () => {
    render(
      <SDNTopology
        nodes={[
          { id: 'n1', name: 'br-lan', type: 'switch' },
          { id: 'n2', name: 'edge', type: 'router' },
          { id: 'n3', name: 'node-7', type: 'host' },
        ]}
        links={[]}
      />,
    );
    for (const [name, type] of [['br-lan', 'switch'], ['edge', 'router'], ['node-7', 'host']]) {
      expect(screen.getByText(name).parentElement?.textContent).toBe(`${name}${type}`);
    }
    expect(screen.queryByText(EMPTY)).toBeNull();
    expect(screen.queryByText('Network Links')).toBeNull();
  });

  it('shows each link by its ends, with the bandwidth when it is known', () => {
    render(
      <SDNTopology
        nodes={[{ id: 'n1', name: 'br-lan', type: 'switch' }]}
        links={[
          { source: 'n1', target: 'n2', bandwidth: 1000 },
          { source: 'n2', target: 'n3' },
        ]}
      />,
    );
    expect(screen.getByText('Network Links')).toBeTruthy();
    expect(screen.getByText('n1 → n2').parentElement?.textContent).toBe('n1 → n21000 Mbps');
    expect(screen.getByText('n2 → n3').parentElement?.textContent).toBe('n2 → n3');
  });

  it('says so when there are no nodes and no links', () => {
    render(<SDNTopology nodes={[]} links={[]} />);
    expect(screen.getByText(EMPTY)).toBeTruthy();
  });
});
