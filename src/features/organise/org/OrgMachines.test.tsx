import { describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@/test/user-event';
import { http, HttpResponse } from 'msw';
import { renderApp } from '@/test/render';
import { orgMay } from '@/test/may';
import { server, signedIn } from '@/test/server';
import { ORG_API } from '@/test/organiser';
import type { components } from '@/api/schema';

type OrgMachine = components['schemas']['OrgMachine'];

const MACHINES = `${ORG_API}/machines`;
const STARTED: OrgMachine = {
  id: 1,
  name: 'machine-1',
  online: true,
  spec: { memory_mb: 7812, cores: 4, disk_gb: 38 },
};
const NEW: OrgMachine = { id: 2, name: 'machine-2', online: false, spec: null };

/** The org's machines as the server holds them; `removed` holds each id deleted. */
function machinesAt() {
  let listed: OrgMachine[] = [STARTED];
  const removed: number[] = [];
  server.use(
    signedIn,
    http.get(ORG_API, () =>
      HttpResponse.json({ display_name: null, description: '', may: orgMay('admin') }),
    ),
    http.get(MACHINES, () => HttpResponse.json(listed)),
    http.post(MACHINES, () => {
      listed = [...listed, NEW];
      return HttpResponse.json(
        {
          id: 2,
          name: 'machine-2',
          command: 'sudo python3 setup.py setup',
          token: 'tok-2',
        },
        { status: 201 },
      );
    }),
    http.delete(`${MACHINES}/:machine`, ({ params }) => {
      removed.push(Number(params['machine']));
      listed = listed.filter((machine) => machine.id !== Number(params['machine']));
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return removed;
}

describe("the org's machines", () => {
  it('lists each machine with what it has, and adds one with its command and token', async () => {
    machinesAt();
    renderApp('/orgs/acme/machines');

    const row = await screen.findByRole('row', { name: /machine-1/ });
    expect(row).toHaveTextContent('Online');
    expect(row).toHaveTextContent('7.6 GB memory, 4 cores, 38 GB disk');

    await userEvent.click(screen.getByRole('button', { name: 'Add machine' }));

    expect(await screen.findByLabelText('Command')).toHaveTextContent(
      'sudo python3 setup.py setup',
    );
    expect(screen.getByLabelText('Token')).toHaveTextContent('tok-2');
    const added = await screen.findByRole('row', { name: /machine-2/ });
    expect(added).toHaveTextContent('OfflineNot started yet');
  });

  it('removes a machine once asked', async () => {
    const removed = machinesAt();
    renderApp('/orgs/acme/machines');

    const row = await screen.findByRole('row', { name: /machine-1/ });
    await userEvent.click(within(row).getByRole('button', { name: 'Remove' }));
    const dialog = await screen.findByRole('dialog', { name: 'Remove machine-1?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Remove' }));

    await waitFor(() => expect(removed).toEqual([1]));
    await waitFor(() =>
      expect(screen.queryByRole('row', { name: /machine-1/ })).not.toBeInTheDocument(),
    );
  });
});
