// #14 item 15: a failed first read of the image list shows only the error,
// never the text that no images were pushed.
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ImagesPage from './page';

vi.mock('@/hooks/use-capabilities', () => ({
  useCapabilities: () => ({
    loading: false,
    error: undefined,
    capability: () => ({ enabled: true }),
  }),
}));

vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

const fetchMock = vi.fn();

describe('ImagesPage failed first read', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('shows only the error when the server refuses the list', async () => {
    fetchMock.mockImplementation(async () => ({
      ok: false,
      status: 500,
      json: async () => ({ error: 'registry is down' }),
      text: async () => 'registry is down',
    }));
    render(<ImagesPage />);

    await screen.findByText(/Failed to load images: HTTP 500: registry is down/);
    expect(screen.queryByText('No images have been pushed to the registry yet.')).toBeNull();
    expect(screen.queryByText(/Push images via/)).toBeNull();
  });

  it('shows only the error when the connection drops', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    render(<ImagesPage />);

    await screen.findByText(/Failed to load images: Failed to fetch/);
    expect(screen.queryByText('No images have been pushed to the registry yet.')).toBeNull();
    expect(screen.queryByText(/Push images via/)).toBeNull();
  });
});
