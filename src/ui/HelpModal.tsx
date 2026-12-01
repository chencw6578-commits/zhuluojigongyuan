import React from 'react';
import { X } from 'lucide-react';

interface HelpModalProps {
  open: boolean;
  onClose: () => void;
}

export const HelpModal: React.FC<HelpModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  const keyBindings = [
    { key: 'W / S 或 ↑ / ↓', desc: '俯冲 / 爬升（Pitch）' },
    { key: 'A / D 或 ← / →', desc: '左倾 / 右倾滚转盘旋（Roll & Bank）' },
    { key: 'Q / E', desc: '方向舵偏航微调（Rudder Yaw）' },
    { key: 'Shift / Ctrl (或 R / F)', desc: '推油门加速 / 收油门减速' },
    { key: 'Space', desc: '紧急加力推进（Boost）' },
    { key: '1 / 2 / 3', desc: '无缝切换 倾转旋翼机 / 水陆侦察机 / 碳纤维滑翔机' },
    { key: 'B', desc: '发射全息生态脉冲扫描（Bio-Scanner）' },
    { key: 'L / Esc', desc: '锁定/解锁最近恐龙 · 国家地理纪录片跟随视角' },
    { key: 'C / M', desc: '切换相机视角（追踪 / 机鼻 / 环绕）· 切换街机/拟真气动' },
    { key: 'H / P', desc: '隐藏或展开底部控制台（沉浸巡航 / 摄影模式）' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-xl bg-[#0d1217] border border-white/15 rounded-xl p-6 text-slate-100 shadow-2xl">
        <div className="flex items-center justify-between pb-3 border-b border-white/10">
          <div>
            <h2 className="font-display text-lg font-bold text-white">飞行操作与生态探索指南</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              8km × 8km 努布拉岛开放空域 · 支持低空水面滑行、垂直倾转悬停与全息生物扫描
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="关闭操作指南"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-4 divide-y divide-white/10">
          {keyBindings.map((item) => (
            <div key={item.key} className="flex items-center justify-between py-2 text-xs gap-4">
              <span className="font-mono-hud text-amber-300 bg-white/5 border border-white/10 rounded px-2 py-1 whitespace-nowrap">
                {item.key}
              </span>
              <span className="text-slate-200 text-right">{item.desc}</span>
            </div>
          ))}
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors cursor-pointer"
          >
            继续巡航
          </button>
        </div>
      </div>
    </div>
  );
};
