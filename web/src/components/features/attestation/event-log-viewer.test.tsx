import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { EventLogViewer } from './event-log-viewer';
import type { EventLogEntry } from '@/types/security';

// Searching after a row was expanded can show a different row expanded
// (#14 changes that), so expansion is only checked on the unfiltered list.

const digestA = 'a1'.repeat(32);
const digestB = 'b2'.repeat(32);
const digestC = 'c3'.repeat(32);

const log: EventLogEntry[] = [
  { pcrIndex: 0, eventType: 'EV_S_CRTM_VERSION', digest: digestA, data: 'firmware 1.2' },
  { pcrIndex: 4, eventType: 'EV_EFI_BOOT_SERVICES_APPLICATION', digest: digestB, data: 'shimx64.efi' },
  {
    pcrIndex: 12,
    eventType: 'EV_IPL',
    digest: digestC,
    data: 'kernel cmdline quiet',
    timestamp: '2026-03-01T10:00:00Z',
  },
];

function search(term: string) {
  fireEvent.change(screen.getByPlaceholderText('Search events...'), { target: { value: term } });
}

function shownTypes(): string[] {
  return ['EV_S_CRTM_VERSION', 'EV_EFI_BOOT_SERVICES_APPLICATION', 'EV_IPL'].filter(
    (t) => screen.queryByText(t) !== null,
  );
}

describe('EventLogViewer', () => {
  afterEach(cleanup);

  it('says so when the log is empty', () => {
    render(<EventLogViewer eventLog={[]} />);
    expect(screen.getByText('No event log entries available')).toBeTruthy();
    expect(screen.queryByPlaceholderText('Search events...')).toBeNull();
  });

  it('lists every entry with a shortened digest and counts them', () => {
    render(<EventLogViewer eventLog={log} />);
    expect(shownTypes()).toHaveLength(3);
    expect(screen.getByText(`${digestA.substring(0, 32)}...`)).toBeTruthy();
    expect(screen.getAllByText('N/A')).toHaveLength(2);
    expect(screen.getByText('Showing 3 of 3 events')).toBeTruthy();
  });

  it('searches by event type, ignoring case', () => {
    render(<EventLogViewer eventLog={log} />);
    search('ev_ipl');
    expect(shownTypes()).toEqual(['EV_IPL']);
    expect(screen.getByText('Showing 1 of 3 events')).toBeTruthy();
  });

  it('searches by PCR index', () => {
    render(<EventLogViewer eventLog={log} />);
    search('4');
    expect(shownTypes()).toEqual(['EV_EFI_BOOT_SERVICES_APPLICATION']);
  });

  it('searches by digest, including the part that is not shown', () => {
    render(<EventLogViewer eventLog={log} />);
    search('B2B2');
    expect(shownTypes()).toEqual(['EV_EFI_BOOT_SERVICES_APPLICATION']);
  });

  it('searches by event data', () => {
    render(<EventLogViewer eventLog={log} />);
    search('firmware');
    expect(shownTypes()).toEqual(['EV_S_CRTM_VERSION']);
  });

  it('says so when nothing matches, and shows everything again when the search is cleared', () => {
    render(<EventLogViewer eventLog={log} />);
    search('nothing-like-this');
    expect(screen.getByText('No events match your search')).toBeTruthy();
    expect(screen.getByText('Showing 0 of 3 events')).toBeTruthy();
    expect(shownTypes()).toEqual([]);
    search('');
    expect(shownTypes()).toHaveLength(3);
  });

  it('shows the full digest and data of a clicked row, and hides them on a second click', () => {
    render(<EventLogViewer eventLog={log} />);
    expect(screen.queryByText('shimx64.efi')).toBeNull();

    fireEvent.click(screen.getByText('EV_EFI_BOOT_SERVICES_APPLICATION'));
    expect(screen.getByText('shimx64.efi')).toBeTruthy();
    expect(screen.getByText(digestB)).toBeTruthy();
    expect(screen.queryByText('firmware 1.2')).toBeNull();
    expect(screen.queryByText('kernel cmdline quiet')).toBeNull();

    fireEvent.click(screen.getByText('EV_EFI_BOOT_SERVICES_APPLICATION'));
    expect(screen.queryByText('shimx64.efi')).toBeNull();
  });
});
