import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "../components/ui/select";
import { SettingResetButton, SettingsRow } from "../components/settings/settingsLayout";
import { useSearchableSetting } from "../components/settings/settingsSearch";
import {
  CHAT_DENSITIES,
  CHAT_DENSITY_LABELS,
  DEFAULT_PANE_DENSITY_SETTINGS,
  isChatDensity,
  isPaneHeaderMode,
  PANE_HEADER_MODE_LABELS,
  PANE_HEADER_MODES,
  usePaneDensityStore,
  type ChatDensityKey,
} from "./paneDensity";

function ChoiceRow<Value extends string>({
  searchId,
  description,
  value,
  defaultValue,
  values,
  labels,
  isValue,
  onChange,
}: {
  searchId: "chat-density" | "split-pane-density" | "split-pane-header";
  description: string;
  value: Value;
  defaultValue: Value;
  values: ReadonlyArray<Value>;
  labels: Record<Value, string>;
  isValue: (value: unknown) => value is Value;
  onChange: (value: Value) => void;
}) {
  const search = useSearchableSetting()(searchId);
  return (
    <SettingsRow
      {...search}
      description={description}
      resetAction={
        value !== defaultValue ? (
          <SettingResetButton
            ariaLabel={`Reset ${search.title.toLowerCase()} to default`}
            onClick={() => onChange(defaultValue)}
          />
        ) : null
      }
      control={
        <div className="w-full sm:w-40">
          <Select
            value={value}
            onValueChange={(next) => {
              if (isValue(next)) onChange(next);
            }}
          >
            <SelectTrigger size="sm" className="w-full min-w-0" aria-label={search.title}>
              <SelectValue>{labels[value]}</SelectValue>
            </SelectTrigger>
            <SelectPopup align="end" alignItemWithTrigger={false}>
              {values.map((option) => (
                <SelectItem key={option} value={option}>
                  {option === defaultValue ? `${labels[option]} (default)` : labels[option]}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </div>
      }
    />
  );
}

function DensityRow({
  settingKey,
  searchId,
  description,
}: {
  settingKey: ChatDensityKey;
  searchId: "chat-density" | "split-pane-density";
  description: string;
}) {
  const density = usePaneDensityStore((settings) => settings[settingKey]);
  const setDensity = usePaneDensityStore((settings) => settings.setDensity);
  return (
    <ChoiceRow
      searchId={searchId}
      description={description}
      value={density}
      defaultValue={DEFAULT_PANE_DENSITY_SETTINGS[settingKey]}
      values={CHAT_DENSITIES}
      labels={CHAT_DENSITY_LABELS}
      isValue={isChatDensity}
      onChange={(next) => setDensity(settingKey, next)}
    />
  );
}

function PaneHeaderRow() {
  const mode = usePaneDensityStore((settings) => settings.splitPaneHeader);
  const setMode = usePaneDensityStore((settings) => settings.setSplitPaneHeader);
  return (
    <ChoiceRow
      searchId="split-pane-header"
      description="The height of each pane header when a tab shows two or more panes. Auto makes it compact in a pane below 720 px high or 640 px wide."
      value={mode}
      defaultValue={DEFAULT_PANE_DENSITY_SETTINGS.splitPaneHeader}
      values={PANE_HEADER_MODES}
      labels={PANE_HEADER_MODE_LABELS}
      isValue={isPaneHeaderMode}
      onChange={setMode}
    />
  );
}

/** The density rows of Settings > Appearance, after the stock "Chat width" row. */
export function PaneDensitySettingsRows() {
  return (
    <>
      <DensityRow
        settingKey="chatDensity"
        searchId="chat-density"
        description="Set the text size and spacing of the timeline and the composer when a tab shows one pane."
      />
      <DensityRow
        settingKey="splitPaneDensity"
        searchId="split-pane-density"
        description="Applies when a tab shows two or more panes."
      />
      <PaneHeaderRow />
    </>
  );
}
