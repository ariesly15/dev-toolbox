import { useState } from "react";
import Modal from "@/components/Modal";
import { useT } from "@/i18n";
import { DEFAULT_PROTOCOLS, normalizeProtocols } from "@/utils/url";

interface ProtocolSettingsPanelProps {
  /** 当前生效的协议列表 */
  protocols: string[];
  /** 需要快速加入草稿的协议（由「不支持的协议」提示进入时传入） */
  pendingScheme?: string | null;
  onSave: (protocols: string[]) => void;
  onClose: () => void;
}

/** 常用自定义协议快捷添加项 */
const SUGGESTIONS = ["ftp", "mailto", "file", "ssh", "weixin", "alipays", "intent"];

export default function ProtocolSettingsPanel(props: ProtocolSettingsPanelProps) {
  const { protocols, pendingScheme, onSave, onClose } = props;
  const t = useT();
  const [draft, setDraft] = useState<string[]>(() => {
    const init = protocols.length > 0 ? [...protocols] : [...DEFAULT_PROTOCOLS];
    if (pendingScheme && !init.includes(pendingScheme)) init.push(pendingScheme);
    return init;
  });
  const [error, setError] = useState(false);

  const handleChange = (index: number, value: string) => {
    setDraft(draft.map((p, i) => (i === index ? value : p)));
    setError(false);
  };

  const handleRemove = (index: number) => {
    setDraft(draft.filter((_, i) => i !== index));
    setError(false);
  };

  const handleAdd = (value = "") => {
    setDraft([...draft, value]);
    setError(false);
  };

  const handleReset = () => {
    setDraft([...DEFAULT_PROTOCOLS]);
    setError(false);
  };

  const handleSave = () => {
    const normalized = normalizeProtocols(draft);
    if (normalized.length === 0) {
      setError(true);
      return;
    }
    onSave(normalized);
    onClose();
  };

  const used = new Set(normalizeProtocols(draft));
  const suggestions = SUGGESTIONS.filter((s) => !used.has(s));

  return (
    <Modal
      open={true}
      onClose={onClose}
      title={t("protocol-settings.title")}
      className="protocol-modal"
      footer={
        <>
          <button className="btn btn-ghost" onClick={handleReset}>
            {t("protocol-settings.reset")}
          </button>
          <span className="protocol-actions">
            <button className="btn" onClick={onClose}>
              {t("common.cancel")}
            </button>
            <button className="btn btn-primary" onClick={handleSave}>
              {t("common.save")}
            </button>
          </span>
        </>
      }
    >
      <p className="protocol-desc">{t("protocol-settings.desc")}</p>
      <label className="field-label">{t("protocol-settings.list-label")}</label>

      <div className="protocol-list">
        {draft.length === 0 && (
          <div className="protocol-empty">{t("protocol-settings.list-empty")}</div>
        )}
        {draft.map((p, i) => (
          <div className="protocol-row" key={i}>
            <input
              className="mono-input"
              type="text"
              value={p}
              placeholder={t("protocol-settings.protocol-placeholder")}
              spellCheck={false}
              autoComplete="off"
              onChange={(e) => handleChange(i, e.target.value)}
            />
            <span className="protocol-suffix">://</span>
            <button className="btn-icon" title={t("common.remove")} onClick={() => handleRemove(i)}>
              ✕
            </button>
          </div>
        ))}
        <button className="btn btn-dashed" onClick={() => handleAdd()}>
          {t("protocol-settings.add")}
        </button>
      </div>

      {suggestions.length > 0 && (
        <div className="protocol-suggest">
          <span className="protocol-suggest-label">{t("protocol-settings.suggestions")}</span>
          {suggestions.map((s) => (
            <button key={s} className="protocol-chip" onClick={() => handleAdd(s)}>
              {s}
            </button>
          ))}
        </div>
      )}

      {error && <div className="banner banner-warning">{t("protocol-settings.empty-error")}</div>}
    </Modal>
  );
}
