import React from 'react';
import { Form, InputGroup } from 'react-bootstrap';
import { FiSearch, FiX } from 'react-icons/fi';
import { useLanguage } from '../../context/LanguageContext';

const SearchBar = ({ value, onChange, placeholder }) => {
  const { t } = useLanguage();

  return (
    <InputGroup className="w-100">
      <InputGroup.Text className="bg-light border-end-0 border-light-subtle text-secondary pe-2">
        <FiSearch />
      </InputGroup.Text>
      <Form.Control
        type="text"
        placeholder={placeholder || t('common.searchPlaceholder')}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="border-start-0 border-light-subtle bg-light shadow-none"
        style={{ borderTopLeftRadius: 0, borderBottomLeftRadius: 0 }}
      />
      {value && (
        <InputGroup.Text 
          className="bg-light border-start-0 border-light-subtle text-secondary cursor-pointer"
          onClick={() => onChange('')}
          style={{ cursor: 'pointer' }}
        >
          <FiX />
        </InputGroup.Text>
      )}
    </InputGroup>
  );
};

export default SearchBar;
