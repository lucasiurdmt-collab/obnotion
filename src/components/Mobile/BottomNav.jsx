import React from 'react';
import {
  BookOpen,
  BookHeart,
  Home,
  CheckCircle2,
  Calendar,
  LayoutGrid,
  Sparkles,
  Users
} from 'lucide-react';

export default function BottomNav({
  activeTab,
  setActiveTab,
  onOpenMobileMenu,
  onAskJarvis,
  darkMode,
  notesCount,
  tasksPendingCount
}) {
  return (
    <nav
      className={`md:hidden fixed bottom-0 left-0 right-0 z-40 border-t flex items-center justify-around px-3 py-2 transition-colors ${
        darkMode
          ? 'bg-[#0d0c0a]/95 border-amber-500/[0.12] text-zinc-400 backdrop-blur-2xl'
          : 'bg-white/95 border-zinc-200 text-zinc-600 backdrop-blur-2xl'
      } pb-safe`}
    >
      {/* 1. Produtividade */}
      <button
        onClick={() => setActiveTab('productivity')}
        className={`flex flex-col items-center justify-center flex-1 py-1 transition-all ${
          activeTab === 'productivity' ? 'text-amber-400 font-semibold' : 'text-zinc-500 hover:text-zinc-300'
        }`}
      >
        <Sparkles className="w-5 h-5" />
        <span className="text-[10px] tracking-tight mt-1">Produtividade</span>
      </button>

      {/* 2. Estudos Bíblicos */}
      <button
        onClick={() => setActiveTab('bible_study')}
        className={`flex flex-col items-center justify-center flex-1 py-1 transition-all ${
          activeTab === 'bible_study' ? 'text-amber-400 font-semibold' : 'text-zinc-500 hover:text-zinc-300'
        }`}
      >
        <BookHeart className="w-5 h-5" />
        <span className="text-[10px] tracking-tight mt-1">Bíblia</span>
      </button>

      {/* 3. Estudo */}
      <button
        onClick={() => setActiveTab('study')}
        className={`flex flex-col items-center justify-center flex-1 py-1 transition-all ${
          activeTab === 'study' ? 'text-amber-400 font-semibold' : 'text-zinc-500 hover:text-zinc-300'
        }`}
      >
        <BookOpen className="w-5 h-5" />
        <span className="text-[10px] tracking-tight mt-1">Idiomas</span>
      </button>

      {/* 3. Ganho de Almas */}
      <button
        onClick={() => setActiveTab('souls')}
        className={`flex flex-col items-center justify-center flex-1 py-1 transition-all ${
          activeTab === 'souls' ? 'text-amber-400 font-semibold' : 'text-zinc-500 hover:text-zinc-300'
        }`}
      >
        <Users className="w-5 h-5" />
        <span className="text-[10px] tracking-tight mt-1">Almas</span>
      </button>
    </nav>
  );
}
