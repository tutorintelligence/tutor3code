import type { EnvironmentId, ModelSelection } from "@t3tools/contracts";
import { draftModelPickMatchesThread } from "@t3tools/shared/model";
import type { ReactNode } from "react";

import { useSettingsScope } from "../components/settings/SettingsScopeContext";
import { appAtomRegistry } from "../rpc/atomRegistry";
import type { SidebarProjectGroupMember } from "../sidebarProjectGrouping";
import { useServerConfigs } from "../state/entities";
import { environmentServerConfigsAtom } from "../state/server";
import { isPreV012Server } from "./oldServerGates.logic";

/** The checkouts whose server has the v0.1.12 workspace folder and layout command RPCs. */
export function V012Checkouts({
  members,
  children,
}: {
  readonly members: ReadonlyArray<SidebarProjectGroupMember>;
  readonly children: (members: ReadonlyArray<SidebarProjectGroupMember>) => ReactNode;
}) {
  const configs = useServerConfigs();
  return children(members.filter((member) => !isPreV012Server(configs.get(member.environmentId))));
}

/**
 * Settings rows of a v0.1.12 setting (workflows). An older server drops the setting from a patch
 * and reads it as off, so its switch would snap back with no error.
 */
export function V012SettingsOnly({ children }: { readonly children: ReactNode }) {
  const { connectedEnvironments } = useSettingsScope();
  return connectedEnvironments.some((environment) => isPreV012Server(environment.serverConfig))
    ? null
    : children;
}

/**
 * A server before v0.1.12 saves the text of a queued-run edit and drops its model. The edit then
 * stops with this reason instead of a save that looks complete.
 */
export function queuedEditModelBlockReason(input: {
  readonly environmentId: EnvironmentId;
  readonly original: ModelSelection | undefined;
  readonly next: ModelSelection | undefined;
}): string | null {
  if (input.original === undefined || input.next === undefined) return null;
  if (!isPreV012Server(appAtomRegistry.get(environmentServerConfigsAtom).get(input.environmentId)))
    return null;
  return draftModelPickMatchesThread(input.next, input.original)
    ? null
    : "This server runs T3 Code 0.1.11 or older and cannot change the model of a queued message. Pick the earlier model to save the edit.";
}
