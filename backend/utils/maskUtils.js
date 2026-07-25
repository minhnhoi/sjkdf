/**
 * Mask an email or username string
 * If it has @, masks everything except first 3 characters before and after @.
 * If no @, masks everything except first 3 characters.
 * @param {string} value 
 * @returns {string} masked string
 */
const maskValue = (value) => {
  if (!value) return '';
  
  if (value.includes('@')) {
    const [localPart, domainPart] = value.split('@');
    
    const maskString = (str) => {
      if (str.length <= 3) {
        return str[0] + '*'.repeat(str.length - 1);
      }
      return str.substring(0, 3) + '*'.repeat(str.length - 3);
    };

    return `${maskString(localPart)}@${maskString(domainPart)}`;
  } else {
    if (value.length <= 3) {
      return value[0] + '*'.repeat(value.length - 1);
    }
    return value.substring(0, 3) + '*'.repeat(value.length - 3);
  }
};

/**
 * Mask password fields
 * @returns {string}
 */
const maskPassword = () => {
  return '••••••••';
};

module.exports = { maskValue, maskPassword };
