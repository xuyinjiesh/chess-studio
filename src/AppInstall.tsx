import { useState } from 'react';
import { CircleCheck, Download, HardDriveDownload, RefreshCw, WifiOff } from 'lucide-react';
import { Modal } from './components';
import { checkForUpdates, installApp, useAppStatus } from './pwa';
import './app-install.css';

const messages = {
  preparing: '正在保存棋盘、规则和全部广场作品，请保持联网。',
  ready: '已保存全部作品，可离线开局、续局或挑战电脑。',
  update: '新版已下载。关闭所有棋局工坊窗口和标签页后，下次打开自动启用。',
  failed: '保存未完成。请检查网络和设备存储空间后重试。',
  unsupported: '当前环境无法离线保存，请使用支持离线应用的浏览器，通过 HTTPS 打开本站。',
};

export function AppInstall() {
  const [open, setOpen] = useState(false);
  const {offline, installed, prompt, online} = useAppStatus();
  const ready = offline === 'ready' || offline === 'update';
  const label = !online ? '离线中' : offline === 'update' ? '新版已就绪'
    : !installed ? '安装与离线' : ready ? '可离线玩' : '离线游玩';
  const Icon = !online ? WifiOff : !installed ? Download : ready ? CircleCheck : HardDriveDownload;
  return <>
    <button type="button" className="app-install" aria-label={label} title={label}
      aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <Icon size={17}/><span>{label}</span>
    </button>
    {open && <Modal title={installed ? '离线游玩' : '安装与离线'} onClose={() => setOpen(false)}>
      <div className="modal-body app-install-body">
        {!installed && <section>
          <div className="app-install-brand">
            <img src={import.meta.env.BASE_URL + 'icons/knight-192.png'} width="48" height="48" alt=""/>
            <div><strong>棋局工坊</strong><p>从桌面直接打开作品广场。</p></div>
          </div>
          {prompt && online ?
            <button className="button primary" onClick={installApp}><Download size={16}/>安装应用</button>
            : <p>在浏览器菜单选择「安装应用」或「添加到主屏幕」。</p>}
        </section>}
        <section className="app-install-status" role="status">
          <strong>{ready ? <CircleCheck size={17}/> : <HardDriveDownload size={17}/>}
            {ready ? '可离线游玩' : '离线准备'}</strong>
          <p>{messages[offline]}</p>
          {offline === 'failed' && online &&
            <button className="button" onClick={checkForUpdates}><RefreshCw size={15}/>重试</button>}
          {ready && <p>联机对弈和 AI 创作需要网络。{offline === 'ready' && '联网时自动检查更新。'}</p>}
        </section>
      </div>
    </Modal>}
  </>;
}
