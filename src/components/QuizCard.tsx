import React from 'react';
import { ExamQuestion, QuizMode } from '../types';
import { motion } from 'motion/react';
import { Check, X } from 'lucide-react';

interface QuizCardProps {
  question: ExamQuestion;
  currentIndex: number;
  totalQuestions: number;
  selectedAnswer: 'A' | 'B' | 'C' | 'D' | null;
  onSelectAnswer: (key: 'A' | 'B' | 'C' | 'D') => void;
  mode: QuizMode;
  isDarkMode?: boolean;
}

export const QuizCard: React.FC<QuizCardProps> = ({
  question,
  currentIndex,
  totalQuestions,
  selectedAnswer,
  onSelectAnswer,
  mode,
  isDarkMode = false,
}) => {
  // If we are in practice mode and the user has answered, reveal the correctness
  const isAnswered = selectedAnswer !== null;

  return (
    <div id="quiz-card-container" className="flex flex-col gap-5 w-full">
      {/* Header Info */}
      <div
        id="quiz-card-header"
        className={`flex items-center justify-between border-b pb-3.5 ${
          isDarkMode ? 'border-white/10' : 'border-slate-200/80'
        }`}
      >
        <div className="flex items-center gap-2 text-xs font-semibold">
          <span
            className={
              mode === 'exam'
                ? isDarkMode
                  ? 'text-indigo-300'
                  : 'text-indigo-600'
                : isDarkMode
                  ? 'text-emerald-300'
                  : 'text-emerald-700'
            }
          >
            {mode === 'exam' ? 'Chế độ Thi thử' : 'Chế độ Ôn tập'}
          </span>
          <span aria-hidden="true" className={isDarkMode ? 'text-slate-600' : 'text-slate-300'}>
            ·
          </span>
          <span className={isDarkMode ? 'text-slate-400' : 'text-slate-500'}>
            {mode === 'exam' ? 'Tự động chuyển câu' : 'Hiển thị đáp án ngay'}
          </span>
        </div>
        <span
          className={`text-xs font-bold font-mono tabular-nums tracking-wide ${
            isDarkMode ? 'text-slate-300' : 'text-slate-600'
          }`}
        >
          Câu {String(currentIndex + 1).padStart(2, '0')} / {String(totalQuestions).padStart(2, '0')}
        </span>
      </div>

      {/* Question Content */}
      <div id="quiz-question-wrapper" className="pt-1">
        <div className="flex gap-3.5 items-start">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center font-mono font-bold text-sm tabular-nums shrink-0 border ${
              isDarkMode
                ? 'bg-indigo-500/15 text-indigo-300 border-indigo-400/25'
                : 'bg-indigo-50 text-indigo-700 border-indigo-200/80'
            }`}
          >
            {currentIndex + 1}
          </div>
          <h2
            id="quiz-question-text"
            className={`text-base sm:text-[19px] font-semibold leading-relaxed font-sans pt-1 ${
              isDarkMode ? 'text-slate-50' : 'text-slate-900'
            }`}
          >
            {question.question}
          </h2>
        </div>
      </div>

      {/* Options Grid */}
      <div id="quiz-options-grid" className="grid grid-cols-1 gap-3 mt-2">
        {question.shuffledOptions.map((option, idx) => {
          const { originalKey, text } = option;
          const isSelected = selectedAnswer === originalKey;
          const isCorrect = originalKey === question.answer;

          let buttonClass =
            'group relative flex items-center w-full p-4 sm:p-[18px] rounded-2xl border text-left transition-all duration-150 cursor-pointer text-sm sm:text-[15px] leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ';
          let labelClass =
            'w-9 h-9 rounded-xl flex items-center justify-center text-xs sm:text-sm font-bold font-mono mr-3.5 shrink-0 transition-all duration-150 border ';

          if (mode === 'practice' && isAnswered) {
            if (isCorrect) {
              if (isDarkMode) {
                buttonClass +=
                  'border-emerald-500/70 bg-emerald-500/15 text-emerald-100 shadow-[0_0_20px_-8px_rgba(16,185,129,0.5)] ';
                labelClass += 'bg-emerald-500 text-white border-emerald-400 shadow-sm ';
              } else {
                buttonClass +=
                  'border-emerald-500 bg-emerald-50 text-emerald-950 shadow-sm ';
                labelClass += 'bg-emerald-600 text-white border-emerald-600 ';
              }
            } else if (isSelected) {
              if (isDarkMode) {
                buttonClass += 'border-rose-500/70 bg-rose-500/15 text-rose-100 ';
                labelClass += 'bg-rose-500 text-white border-rose-400 ';
              } else {
                buttonClass += 'border-rose-400 bg-rose-50 text-rose-950 ';
                labelClass += 'bg-rose-600 text-white border-rose-600 ';
              }
            } else {
              if (isDarkMode) {
                buttonClass +=
                  'border-white/5 bg-white/[0.015] text-slate-500 opacity-50 cursor-not-allowed ';
                labelClass += 'bg-white/5 text-slate-500 border-white/10 ';
              } else {
                buttonClass +=
                  'border-slate-200/70 bg-slate-50/60 text-slate-400 opacity-55 cursor-not-allowed ';
                labelClass += 'bg-slate-100 text-slate-400 border-slate-200 ';
              }
            }
          } else {
            if (isSelected) {
              if (isDarkMode) {
                buttonClass +=
                  'border-indigo-400 bg-indigo-500/18 text-white shadow-[0_8px_28px_-10px_rgba(99,102,241,0.55)] ring-1 ring-indigo-400/40 ';
                labelClass += 'bg-indigo-500 text-white border-indigo-400 shadow-sm ';
              } else {
                buttonClass +=
                  'border-indigo-600 bg-indigo-50/90 text-indigo-950 shadow-[0_8px_24px_-12px_rgba(79,70,229,0.45)] ring-1 ring-indigo-500/20 ';
                labelClass += 'bg-indigo-600 text-white border-indigo-600 shadow-sm ';
              }
            } else {
              if (isDarkMode) {
                buttonClass +=
                  'border-white/10 bg-white/[0.03] hover:border-indigo-400/60 hover:bg-white/[0.06] text-slate-200 ';
                labelClass +=
                  'bg-white/[0.06] border-white/15 text-slate-300 group-hover:bg-indigo-500 group-hover:text-white group-hover:border-indigo-400 ';
              } else {
                buttonClass +=
                  'border-slate-200 bg-slate-50/50 hover:border-indigo-400 hover:bg-indigo-50/40 text-slate-800 ';
                labelClass +=
                  'bg-white border-slate-200 text-slate-700 group-hover:bg-indigo-600 group-hover:text-white group-hover:border-indigo-600 ';
              }
            }
          }

          const optionLetter = String.fromCharCode(65 + idx);

          return (
            <motion.button
              key={`${question.id}-opt-${idx}`}
              id={`option-${idx}`}
              onClick={() => {
                if (mode === 'practice' && isAnswered) return;
                onSelectAnswer(originalKey);
              }}
              whileHover={mode === 'practice' && isAnswered ? undefined : { x: 2 }}
              whileTap={{ scale: mode === 'practice' && isAnswered ? 1 : 0.992 }}
              className={buttonClass}
              disabled={mode === 'practice' && isAnswered}
            >
              <span className={labelClass}>{optionLetter}</span>
              <span
                className={`flex-1 font-normal pr-2 ${
                  mode === 'practice' && isAnswered
                    ? ''
                    : isSelected
                      ? isDarkMode
                        ? 'text-white font-medium'
                        : 'text-indigo-950 font-medium'
                      : isDarkMode
                        ? 'text-slate-200'
                        : 'text-slate-800'
                }`}
              >
                {text}
              </span>

              {/* Status Icons for practice mode */}
              {mode === 'practice' && isAnswered && (
                <div className="flex-shrink-0 ml-2 flex items-center gap-2">
                  {isCorrect && (
                    <>
                      <span
                        className={`hidden sm:inline text-xs font-bold ${
                          isDarkMode ? 'text-emerald-300' : 'text-emerald-700'
                        }`}
                      >
                        Đáp án đúng
                      </span>
                      <div className="w-7 h-7 rounded-full bg-emerald-500 flex items-center justify-center text-white shadow-sm">
                        <Check className="w-4 h-4" />
                      </div>
                    </>
                  )}
                  {isSelected && !isCorrect && (
                    <>
                      <span
                        className={`hidden sm:inline text-xs font-bold ${
                          isDarkMode ? 'text-rose-300' : 'text-rose-700'
                        }`}
                      >
                        Chưa đúng
                      </span>
                      <div className="w-7 h-7 rounded-full bg-rose-500 flex items-center justify-center text-white shadow-sm">
                        <X className="w-4 h-4" />
                      </div>
                    </>
                  )}
                </div>
              )}
            </motion.button>
          );
        })}
      </div>
    </div>
  );
};
