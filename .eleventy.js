const postcss = require("postcss");
const tailwindcss = require("tailwindcss");
const autoprefixer = require("autoprefixer");

module.exports = function (eleventyConfig) {
  // Pass through CSS and JS files without processing
  eleventyConfig.addPassthroughCopy("src/js");
  eleventyConfig.addPassthroughCopy("src/assets");

  // Process CSS through Tailwind
  eleventyConfig.addNunjucksAsyncFilter("postcss", async (cssCode) => {
    const result = await postcss([tailwindcss, autoprefixer]).process(cssCode, {
      from: undefined,
    });
    return result.css;
  });

  return {
    dir: {
      input: "src",
      output: "dist",
    },
    templateFormats: ["html", "njk", "css"],
  };
};
