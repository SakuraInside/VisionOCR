
import React from 'react';
import { useAppContext } from '../contexts/AppContext';
import { useAuth } from '../contexts/AuthContext';

interface SidebarProps {
  activeTab: string;
  setActiveTab: (tab: 'dashboard' | 'history' | 'settings' | 'logs') => void;
}

const Sidebar: React.FC<SidebarProps> = ({ activeTab, setActiveTab }) => {
  const { databaseStatus, settings } = useAppContext();
  const { user, isGuest, logout } = useAuth();
  const navItems = [
    { id: 'dashboard', icon: 'fa-video', label: 'Live Monitor' },
    { id: 'history', icon: 'fa-database', label: 'Recognition Log' },
    { id: 'logs', icon: 'fa-terminal', label: 'Logs' },
    { id: 'settings', icon: 'fa-cog', label: 'Configuration' },
  ];

  return (
    <aside className="w-64 bg-slate-800 border-r border-slate-700 flex flex-col">
      <div className="p-6 border-b border-slate-700">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-indigo-600 rounded-lg flex items-center justify-center shadow-lg shadow-indigo-500/20">
            <i className="fas fa-microchip text-white text-xl"></i>
          </div>
          <h1 className="font-bold text-xl tracking-tight">VisionOCR</h1>
        </div>
      </div>
      
      <nav className="flex-1 p-4 space-y-2">
        {navItems.map((item) => (
          <button
            key={item.id}
            onClick={() => setActiveTab(item.id as any)}
            className={`w-full flex items-center gap-4 px-4 py-3 rounded-xl transition-all duration-200 ${
              activeTab === item.id 
                ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-600/20' 
                : 'text-slate-400 hover:bg-slate-700 hover:text-slate-200'
            }`}
          >
            <i className={`fas ${item.icon} w-5`}></i>
            <span className="font-medium">{item.label}</span>
          </button>
        ))}
      </nav>

      <div className="p-4 border-t border-slate-700 space-y-3">
        {(user || isGuest) && (
          <button
            onClick={logout}
            className="w-full flex items-center justify-center gap-2 py-2.5 text-slate-400 hover:text-red-400 hover:bg-red-500/10 rounded-xl transition-all text-sm font-medium"
          >
            <i className="fas fa-sign-out-alt"></i>
            {user ? `Выйти (${user.username})` : 'Выйти (гость)'}
          </button>
        )}
        <div className="bg-slate-900/50 p-4 rounded-xl border border-slate-700">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs text-slate-500 uppercase font-bold tracking-wider">System Status</span>
            <div className={`w-2 h-2 rounded-full ${databaseStatus.connected ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'}`}></div>
          </div>
          <p className="text-sm text-slate-300">
            База: {databaseStatus.connected ? 'Подключено' : 'Нет'}
          </p>
          <p className="text-sm text-slate-300">
            Camera: {settings.cameraType === 'PHONE' ? `Phone (${settings.phoneCameraAddress || '—'})` : settings.cameraType}
          </p>
          <p className="text-sm text-slate-300">Engine: EasyOCR</p>
          {databaseStatus.error && (
            <p className="text-xs text-red-400 mt-1 truncate" title={databaseStatus.error}>
              {databaseStatus.error}
            </p>
          )}
        </div>
      </div>
    </aside>
  );
};

export default Sidebar;
