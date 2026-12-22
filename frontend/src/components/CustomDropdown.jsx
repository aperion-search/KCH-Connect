import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export default function CustomDropdown({
  options = [],
  value,
  onChange,
  placeholder = 'Select option...',
  searchPlaceholder = 'Search...',
  searchable = false,
  className = ''
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [position, setPosition] = useState(null);
  const buttonRef = useRef(null);
  const searchRef = useRef(null);

  const normalizedOptions = useMemo(() => options.map(option => (
    typeof option === 'object' && option !== null
      ? { value: option.value, label: option.label ?? option.name ?? String(option.value) }
      : { value: option, label: String(option) }
  )), [options]);
  const selectedOption = normalizedOptions.find(option => String(option.value) === String(value));
  const filteredOptions = normalizedOptions.filter(option => option.label.toLowerCase().includes(searchTerm.toLowerCase()));
  const showSearch = searchable || normalizedOptions.length > 5;

  const closeMenu = () => {
    setIsOpen(false);
    setSearchTerm('');
  };

  const updatePosition = () => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const maxHeight = Math.min(256, window.innerHeight - 24);
    const menuHeight = Math.min(maxHeight, 240);
    const openUp = window.innerHeight - rect.bottom < menuHeight && rect.top > menuHeight;
    setPosition({
      left: Math.max(8, Math.min(rect.left, window.innerWidth - rect.width - 8)),
      top: openUp ? Math.max(8, rect.top - maxHeight - 4) : Math.min(rect.bottom + 4, window.innerHeight - maxHeight - 8),
      width: rect.width,
      maxHeight
    });
  };

  useEffect(() => {
    if (!isOpen) return undefined;
    updatePosition();
    const onKeyDown = event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeMenu();
        buttonRef.current?.focus();
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex(index => {
          const next = event.key === 'ArrowDown' ? index + 1 : index - 1;
          return Math.max(0, Math.min(filteredOptions.length - 1, next));
        });
      } else if (event.key === 'Enter' && filteredOptions[activeIndex]) {
        event.preventDefault();
        onChange(filteredOptions[activeIndex].value);
        closeMenu();
        buttonRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    if (showSearch) searchRef.current?.focus();
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isOpen, activeIndex, filteredOptions, showSearch, onChange]);

  useEffect(() => {
    setActiveIndex(0);
  }, [searchTerm]);

  return (
    <div className={`relative w-full ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        onClick={() => isOpen ? closeMenu() : setIsOpen(true)}
        onKeyDown={event => {
          if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            setIsOpen(true);
          }
        }}
        className="w-full px-4 py-2.5 bg-white border border-gray-300 rounded-xl flex items-center justify-between cursor-pointer shadow-sm hover:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500"
      >
        <span className={`truncate ${!selectedOption ? 'text-gray-400' : 'text-gray-800'}`}>
          {selectedOption?.label || placeholder}
        </span>
        <i className={`fa-solid fa-chevron-down text-gray-400 text-xs transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} aria-hidden="true"></i>
      </button>
      {isOpen && createPortal(
        <>
          <button type="button" aria-label="Close dropdown" className="fixed inset-0 z-[100]" onClick={closeMenu} />
          <div
            className="fixed z-[101] bg-white border border-gray-200 rounded-xl shadow-xl overflow-hidden flex flex-col"
            style={position || { visibility: 'hidden' }}
          >
            {showSearch && (
              <div className="p-2 border-b border-gray-100 bg-gray-50">
                <input
                  ref={searchRef}
                  type="search"
                  value={searchTerm}
                  onChange={event => setSearchTerm(event.target.value)}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  className="w-full px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-sm outline-none focus:border-primary-500"
                />
              </div>
            )}
            <div role="listbox" className="overflow-y-auto p-1" style={{ maxHeight: position?.maxHeight || 240 }}>
              {filteredOptions.length === 0 ? (
                <div className="py-3 text-center text-sm text-gray-400">No options found</div>
              ) : filteredOptions.map((option, index) => {
                const selected = String(option.value) === String(value);
                return (
                  <button
                    key={`${String(option.value)}-${index}`}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => {
                      onChange(option.value);
                      closeMenu();
                      buttonRef.current?.focus();
                    }}
                    className={`w-full px-3 py-2 text-left text-sm rounded-lg transition-colors flex items-center justify-between ${
                      selected || activeIndex === index ? 'bg-primary-50 text-primary-700 font-semibold' : 'text-gray-700 hover:bg-gray-100'
                    }`}
                  >
                    <span>{option.label}</span>
                    {selected && <i className="fa-solid fa-check text-xs" aria-hidden="true"></i>}
                  </button>
                );
              })}
            </div>
          </div>
        </>,
        document.body
      )}
    </div>
  );
}
