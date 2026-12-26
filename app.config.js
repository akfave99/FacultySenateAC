module.exports = ({ config }) => {
  if (process.env.FACULTY_SENATE_IOS_PILOT !== '1') {
    return config;
  }

  return {
    ...config,
    ios: {
      ...config.ios,
      bundleIdentifier: 'com.akfave99.facultysenateac.pilot',
      infoPlist: {
        ...config.ios?.infoPlist,
        ITSAppUsesNonExemptEncryption: false,
      },
    },
  };
};
