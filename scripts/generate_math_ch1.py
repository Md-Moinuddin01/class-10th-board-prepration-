import json
import math
import hashlib
import os

questions = []

def add_q(q_en, q_hi, opts_en, opts_hi, correct_idx, exp_en, exp_hi):
    assert len(opts_en) == 4 and len(opts_hi) == 4
    assert len(set(opts_en)) == 4, f"Duplicate EN options in {q_en}: {opts_en}"
    assert len(set(opts_hi)) == 4, f"Duplicate HI options in {q_hi}: {opts_hi}"
    assert 0 <= correct_idx < 4
    questions.append({
        "question_en": q_en,
        "question_hi": q_hi,
        "options_en": opts_en,
        "options_hi": opts_hi,
        "correct_index": correct_idx,
        "explanation_en": exp_en,
        "explanation_hi": exp_hi,
    })

def distinct_nums(correct, candidates):
    res = [correct]
    for c in candidates:
        if c not in res and c != correct:
            res.append(c)
        if len(res) == 4:
            break
    offset = 1
    while len(res) < 4:
        val = correct + offset
        if val not in res:
            res.append(val)
        offset += 1
    return res

# --- SECTION A: 35 Conceptual & Board-Exam Core MCQs (BSEB previous style) ---
core_conceptual = [
    (
        "Euclid's division lemma states that for any two positive integers a and b, there exist unique integers q and r such that a = bq + r, where:",
        "यूक्लिड विभाजन प्रमेयिका के अनुसार दो धनात्मक पूर्णांक a और b के लिए अद्वितीय पूर्णांक q और r इस प्रकार विद्यमान हैं कि a = bq + r, जहाँ:",
        ["0 <= r < b", "0 < r < b", "0 <= r <= b", "r > b"],
        ["0 <= r < b", "0 < r < b", "0 <= r <= b", "r > b"],
        0,
        "By Euclid's division lemma, remainder r satisfies 0 <= r < b.",
        "यूक्लिड विभाजन प्रमेयिका के अनुसार शेषफल r हमेशा 0 <= r < b को संतुष्ट करता है।"
    ),
    (
        "Euclid's division algorithm is a technique used to compute the:",
        "यूक्लिड विभाजन एल्गोरिथ्म का प्रयोग किसे ज्ञात करने के लिए किया जाता है?",
        ["HCF of two positive integers", "LCM of two positive integers", "Square root of a number", "Cube of an integer"],
        ["दो धनात्मक पूर्णांकों का म.स. (HCF)", "दो धनात्मक पूर्णांकों का ल.स. (LCM)", "किसी संख्या का वर्गमूल", "किसी पूर्णांक का घन"],
        0,
        "Euclid's division algorithm finds the Highest Common Factor (HCF) of two positive integers.",
        "यूक्लिड विभाजन एल्गोरिथ्म से दो धनात्मक पूर्णांकों का महत्तम समापवर्तक (HCF) निकाला जाता है।"
    ),
    (
        "For any two positive integers a and b, the relation between HCF and LCM is:",
        "किन्हीं दो धनात्मक पूर्णांकों a और b के लिए HCF और LCM के बीच संबंध है:",
        ["HCF(a, b) x LCM(a, b) = a x b", "HCF(a, b) + LCM(a, b) = a + b", "HCF(a, b) / LCM(a, b) = a / b", "HCF(a, b) - LCM(a, b) = a - b"],
        ["HCF(a, b) x LCM(a, b) = a x b", "HCF(a, b) + LCM(a, b) = a + b", "HCF(a, b) / LCM(a, b) = a / b", "HCF(a, b) - LCM(a, b) = a - b"],
        0,
        "For two positive integers, the product of HCF and LCM equals the product of the two numbers.",
        "दो धनात्मक पूर्णांकों का गुणनफल उनके HCF और LCM के गुणनफल के बराबर होता है।"
    ),
    (
        "What is the HCF of two consecutive positive integers?",
        "दो क्रमागत (लगातार) धनात्मक पूर्णांकों का HCF (म.स.) क्या होता है?",
        ["1", "2", "0", "Product of the two numbers"],
        ["1", "2", "0", "दोनों संख्याओं का गुणनफल"],
        0,
        "Any two consecutive integers share no common prime factor other than 1, so their HCF is 1.",
        "दो लगातार पूर्णांकों में 1 के अतिरिक्त कोई उभयनिष्ठ गुणनखंड नहीं होता, अतः HCF = 1।"
    ),
    (
        "What is the HCF of two consecutive even numbers?",
        "दो क्रमिक सम संख्याओं का HCF (म.स.) क्या होगा?",
        ["2", "1", "4", "0"],
        ["2", "1", "4", "0"],
        0,
        "Two consecutive even numbers (2n and 2n+2) have 2 as their greatest common divisor.",
        "दो क्रमिक सम संख्याओं (2n और 2n+2) का महत्तम समापवर्तक हमेशा 2 होता है।"
    ),
    (
        "What is the HCF of two co-prime numbers?",
        "दो सह-अभाज्य (co-prime) संख्याओं का म.स. (HCF) कितना होता है?",
        ["1", "2", "0", "Their product"],
        ["1", "2", "0", "उनका गुणनफल"],
        0,
        "Co-prime numbers are defined as integers whose HCF is 1.",
        "सह-अभाज्य संख्याएँ वे होती हैं जिनका म.स. (HCF) 1 होता है।"
    ),
    (
        "Which of the following is the smallest composite number?",
        "निम्नलिखित में से सबसे छोटी भाज्य (composite) संख्या कौन-सी है?",
        ["4", "1", "2", "3"],
        ["4", "1", "2", "3"],
        0,
        "1 is neither prime nor composite; 2 and 3 are prime; 4 is the smallest composite number.",
        "1 न अभाज्य है न भाज्य; 2 और 3 अभाज्य हैं; अतः 4 सबसे छोटी भाज्य संख्या है।"
    ),
    (
        "Which of the following is the smallest prime number?",
        "सबसे छोटी अभाज्य संख्या कौन-सी है?",
        ["2", "1", "3", "0"],
        ["2", "1", "3", "0"],
        0,
        "2 is the smallest prime number and the only even prime number.",
        "2 सबसे छोटी अभाज्य संख्या है और एकमात्र सम अभाज्य संख्या भी है।"
    ),
    (
        "What is the HCF of the smallest prime number and the smallest composite number?",
        "सबसे छोटी अभाज्य संख्या और सबसे छोटी भाज्य संख्या का HCF क्या है?",
        ["2", "1", "4", "8"],
        ["2", "1", "4", "8"],
        0,
        "Smallest prime = 2 and smallest composite = 4. HCF(2, 4) = 2.",
        "सबसे छोटी अभाज्य = 2 और सबसे छोटी भाज्य = 4। अतः HCF(2, 4) = 2।"
    ),
    (
        "What is the LCM of the smallest prime number and the smallest composite number?",
        "सबसे छोटी अभाज्य संख्या और सबसे छोटी भाज्य संख्या का LCM क्या है?",
        ["4", "2", "6", "8"],
        ["4", "2", "6", "8"],
        0,
        "Smallest prime = 2 and smallest composite = 4. LCM(2, 4) = 4.",
        "सबसे छोटी अभाज्य = 2 और सबसे छोटी भाज्य = 4। अतः LCM(2, 4) = 4।"
    ),
    (
        "Pi (π) is which type of number?",
        "पाई (π) किस प्रकार की संख्या है?",
        ["Irrational number", "Rational number", "Integer", "Natural number"],
        ["अपरिमेय संख्या", "परिमेय संख्या", "पूर्णांक", "प्राकृत संख्या"],
        0,
        "π is an irrational number because its decimal expansion is non-terminating and non-repeating.",
        "π एक अपरिमेय संख्या है क्योंकि इसका दशमलव प्रसार असांत और अनावर्ती होता है।"
    ),
    (
        "22/7 is which type of number?",
        "22/7 किस प्रकार की संख्या है?",
        ["Rational number", "Irrational number", "Whole number", "Prime number"],
        ["परिमेय संख्या", "अपरिमेय संख्या", "पूर्ण संख्या", "अभाज्य संख्या"],
        0,
        "22/7 is in p/q form where p=22, q=7 != 0 are integers, so it is a rational number.",
        "22/7, p/q के रूप में है जहाँ p और q पूर्णांक हैं तथा q != 0, इसलिए यह परिमेय संख्या है।"
    ),
    (
        "The decimal expansion of a rational number p/q (in lowest form) is terminating if the prime factorization of q is of the form:",
        "एक परिमेय संख्या p/q (सरलतम रूप) का दशमलव प्रसार सांत (terminating) होता है यदि q का अभाज्य गुणनखंड निम्न रूप का हो:",
        ["2^n x 5^m", "2^n x 3^m", "3^n x 5^m", "7^n x 2^m"],
        ["2^n x 5^m", "2^n x 3^m", "3^n x 5^m", "7^n x 2^m"],
        0,
        "Only prime factors 2 and 5 in the denominator q produce a terminating decimal.",
        "हर q के अभाज्य गुणनखंड में केवल 2 और 5 होने पर ही दशमलव प्रसार सांत होता है।"
    ),
    (
        "The product of a non-zero rational number and an irrational number is always:",
        "एक शून्येतर परिमेय संख्या और एक अपरिमेय संख्या का गुणनफल हमेशा होता है:",
        ["Irrational", "Rational", "An integer", "Zero"],
        ["अपरिमेय", "परिमेय", "पूर्णांक", "शून्य"],
        0,
        "A non-zero rational multiplied by an irrational number is always irrational.",
        "शून्येतर परिमेय और अपरिमेय संख्या का गुणनफल सदैव अपरिमेय होता है।"
    ),
    (
        "The sum of a rational number and an irrational number is always:",
        "एक परिमेय और एक अपरिमेय संख्या का योगफल हमेशा होता है:",
        ["Irrational", "Rational", "Natural", "Even"],
        ["अपरिमेय", "परिमेय", "प्राकृत", "सम"],
        0,
        "Adding a rational number to an irrational number always yields an irrational number.",
        "परिमेय और अपरिमेय संख्या का योग सदैव अपरिमेय संख्या होता है।"
    ),
    (
        "Which statement correctly describes the Fundamental Theorem of Arithmetic?",
        "अंकगणित की आधारभूत प्रमेय (Fundamental Theorem of Arithmetic) क्या कहती है?",
        [
            "Every composite number can be expressed uniquely as a product of primes (apart from order)",
            "Every prime number is odd",
            "Sum of two primes is always prime",
            "Every rational number has a terminating decimal"
        ],
        [
            "प्रत्येक भाज्य संख्या को अभाज्य संख्याओं के गुणनफल के रूप में अद्वितीय ढंग से व्यक्त किया जा सकता है",
            "प्रत्येक अभाज्य संख्या विषम होती है",
            "दो अभाज्य संख्याओं का योग हमेशा अभाज्य होता है",
            "प्रत्येक परिमेय संख्या का दशमलव प्रसार सांत होता है"
        ],
        0,
        "The Fundamental Theorem of Arithmetic guarantees unique prime factorization up to ordering.",
        "अंकगणित की आधारभूत प्रमेय के अनुसार प्रत्येक भाज्य संख्या का अभाज्य गुणनखंड क्रम को छोड़कर अद्वितीय होता है।"
    ),
    (
        "If n is any natural number, then 6^n - 5^n always ends with the digit:",
        "यदि n कोई प्राकृत संख्या है, तो 6^n - 5^n हमेशा किस अंक पर समाप्त होगा?",
        ["1", "5", "6", "0"],
        ["1", "5", "6", "0"],
        0,
        "For every natural number n, 6^n ends in 6 and 5^n ends in 5, so 6^n - 5^n ends in 6 - 5 = 1.",
        "प्रत्येक प्राकृत संख्या n के लिए 6^n का इकाई अंक 6 और 5^n का 5 होता है, अतः अंतर 6 - 5 = 1 पर समाप्त होगा।"
    ),
    (
        "Can 4^n end with the digit 0 for any natural number n?",
        "क्या किसी प्राकृत संख्या n के लिए 4^n अंक 0 पर समाप्त हो सकता है?",
        ["No, because 5 is not a prime factor of 4", "Yes, for n = 5", "Yes, for n = 10", "Yes, for all even n"],
        ["नहीं, क्योंकि 4 के अभाज्य गुणनखंड में 5 नहीं है", "हाँ, n = 5 के लिए", "हाँ, n = 10 के लिए", "हाँ, सभी सम n के लिए"],
        0,
        "To end in 0, a number must be divisible by 2 and 5. 4^n = 2^(2n) has no factor of 5.",
        "0 पर समाप्त होने के लिए 2 और 5 दोनों गुणनखंड होने चाहिए। 4^n = 2^(2n) में 5 नहीं है।"
    ),
    (
        "Between any two distinct rational numbers, how many rational numbers exist?",
        "किन्हीं दो भिन्न परिमेय संख्याओं के बीच कितनी परिमेय संख्याएँ होती हैं?",
        ["Infinitely many", "Only one", "Ten", "None"],
        ["अनंत (Infinitely many)", "केवल एक", "दस", "कोई नहीं"],
        0,
        "Rational numbers are dense: there are infinitely many rationals between any two distinct rationals.",
        "दो भिन्न परिमेय संख्याओं के बीच अनंत परिमेय संख्याएँ स्थित होती हैं।"
    ),
    (
        "If p is a prime number and p divides a^2 (where a is a positive integer), then:",
        "यदि p एक अभाज्य संख्या है और p, a^2 को विभाजित करती है (जहाँ a धनात्मक पूर्णांक है), तो:",
        ["p divides a", "p divides a + 1", "a divides p", "p = a"],
        ["p, a को विभाजित करती है", "p, a + 1 को विभाजित करती है", "a, p को विभाजित करती है", "p = a"],
        0,
        "By Euclid's prime theorem, if prime p divides a^2, then p must divide a.",
        "प्रमेय के अनुसार यदि अभाज्य संख्या p, a^2 को विभाजित करती है तो p, a को भी विभाजित करेगी।"
    ),
    (
        "Which of the following is an irrational number?",
        "निम्नलिखित में से कौन-सी संख्या अपरिमेय है?",
        ["sqrt(3)", "sqrt(4)", "sqrt(9)", "sqrt(16/25)"],
        ["sqrt(3)", "sqrt(4)", "sqrt(9)", "sqrt(16/25)"],
        0,
        "3 is not a perfect square, so sqrt(3) is irrational, while sqrt(4)=2, sqrt(9)=3, sqrt(16/25)=4/5 are rational.",
        "3 पूर्ण वर्ग नहीं है इसलिए sqrt(3) अपरिमेय है, जबकि बाकी सभी परिमेय हैं।"
    ),
    (
        "Which of the following is a rational number?",
        "निम्नलिखित में से कौन-सी संख्या परिमेय है?",
        ["sqrt(64/81)", "sqrt(2)", "sqrt(3)", "2 + sqrt(5)"],
        ["sqrt(64/81)", "sqrt(2)", "sqrt(3)", "2 + sqrt(5)"],
        0,
        "sqrt(64/81) = 8/9, which is a ratio of two integers (rational).",
        "sqrt(64/81) = 8/9 है, जो एक परिमेय संख्या है।"
    ),
    (
        "What is the decimal representation of 0.3333... (0.3 bar) in p/q form?",
        "0.3333... (0.3 बार) का p/q रूप क्या होगा?",
        ["1/3", "3/10", "1/9", "3/99"],
        ["1/3", "3/10", "1/9", "3/99"],
        0,
        "Let x = 0.333... -> 10x = 3.333... -> 9x = 3 -> x = 3/9 = 1/3.",
        "माना x = 0.333..., तो 10x - x = 3, अतः 9x = 3 => x = 1/3।"
    ),
    (
        "A number that has a non-terminating and repeating decimal expansion is always:",
        "जिस संख्या का दशमलव प्रसार असांत और आवर्ती (repeating) होता है, वह हमेशा होती है:",
        ["A rational number", "An irrational number", "A prime number", "An imaginary number"],
        ["एक परिमेय संख्या", "एक अपरिमेय संख्या", "एक अभाज्य संख्या", "एक काल्पनिक संख्या"],
        0,
        "Non-terminating repeating decimals can always be written as p/q, so they are rational.",
        "असांत आवर्ती दशमलव को p/q के रूप में लिखा जा सकता है, अतः यह परिमेय संख्या है।"
    ),
    (
        "Every even integer is of the form (where q is an integer):",
        "प्रत्येक सम पूर्णांक किस रूप का होता है (जहाँ q एक पूर्णांक है)?",
        ["2q", "2q + 1", "4q + 1", "2q + 3"],
        ["2q", "2q + 1", "4q + 1", "2q + 3"],
        0,
        "Every even integer is divisible by 2, so it has the form 2q.",
        "प्रत्येक सम पूर्णांक 2 से विभाज्य होता है, अतः वह 2q के रूप का होता है।"
    ),
    (
        "Every odd integer is of the form (where q is an integer):",
        "प्रत्येक विषम पूर्णांक किस रूप का होता है (जहाँ q एक पूर्णांक है)?",
        ["2q + 1", "2q", "4q", "6q"],
        ["2q + 1", "2q", "4q", "6q"],
        0,
        "An odd integer leaves remainder 1 when divided by 2, so it is of the form 2q + 1.",
        "किसी विषम पूर्णांक को 2 से भाग देने पर शेषफल 1 आता है, अतः यह 2q + 1 रूप का होता है।"
    ),
    (
        "For some integer m, every positive odd integer square is of the form:",
        "किसी धनात्मक विषम पूर्णांक का वर्ग किस रूप का होता है (जहाँ k कोई पूर्णांक है)?",
        ["8k + 1", "8k + 2", "8k + 3", "8k + 5"],
        ["8k + 1", "8k + 2", "8k + 3", "8k + 5"],
        0,
        "For any odd integer 2n+1, (2n+1)^2 = 4n(n+1) + 1. Since n(n+1) is even, it equals 8k + 1.",
        "विषम पूर्णांक (2n+1) का वर्ग 4n(n+1) + 1 = 8k + 1 के रूप का होता है।"
    ),
    (
        "If a and b are two positive integers such that a = bq + r, then HCF(a, b) is equal to:",
        "यदि दो धनात्मक पूर्णांक a और b के लिए a = bq + r हो, तो HCF(a, b) किसके बराबर होगा?",
        ["HCF(b, r)", "HCF(a, r)", "HCF(q, r)", "HCF(a, q)"],
        ["HCF(b, r)", "HCF(a, r)", "HCF(q, r)", "HCF(a, q)"],
        0,
        "This property forms the core step of Euclid's division algorithm: HCF(a, b) = HCF(b, r).",
        "यूक्लिड विभाजन एल्गोरिथ्म के मुख्य गुण के अनुसार HCF(a, b) = HCF(b, r) होता है।"
    ),
    (
        "Which of the following numbers is composite?",
        "निम्नलिखित में से कौन-सी संख्या भाज्य (composite) है?",
        ["7 x 11 x 13 + 13", "17", "23", "31"],
        ["7 x 11 x 13 + 13", "17", "23", "31"],
        0,
        "7 x 11 x 13 + 13 = 13(7 x 11 + 1) = 13 x 78, which has factors other than 1 and itself.",
        "7 x 11 x 13 + 13 = 13 x 78, जिसके 1 और स्वयं के अलावा गुणनखंड हैं, अतः यह भाज्य है।"
    ),
    (
        "What is the value of (3 + sqrt(3))(3 - sqrt(3))?",
        "(3 + sqrt(3))(3 - sqrt(3)) का मान क्या है?",
        ["6 (Rational)", "6*sqrt(3) (Irrational)", "12 (Rational)", "3 (Rational)"],
        ["6 (परिमेय)", "6*sqrt(3) (अपरिमेय)", "12 (परिमेय)", "3 (परिमेय)"],
        0,
        "Using (a+b)(a-b) = a^2 - b^2: 3^2 - (sqrt(3))^2 = 9 - 3 = 6, which is rational.",
        "(a+b)(a-b) = a^2 - b^2 से 9 - 3 = 6, जो एक परिमेय संख्या है।"
    ),
    (
        "If two numbers have HCF = 1, they are called:",
        "यदि दो संख्याओं का म.स. (HCF) 1 हो, तो वे क्या कहलाती हैं?",
        ["Co-prime numbers", "Twin primes", "Composite numbers", "Perfect squares"],
        ["सह-अभाज्य संख्याएँ", "युग्म अभाज्य", "भाज्य संख्याएँ", "पूर्ण वर्ग"],
        0,
        "Pairs of integers with HCF = 1 are called co-prime (relatively prime) numbers.",
        "जिन दो संख्याओं का HCF 1 होता है उन्हें सह-अभाज्य संख्याएँ कहते हैं।"
    ),
    (
        "Which of the following fractions has a non-terminating repeating decimal expansion?",
        "निम्नलिखित में से किस भिन्न का दशमलव प्रसार असांत आवर्ती है?",
        ["7/210", "3/8", "13/125", "7/80"],
        ["7/210", "3/8", "13/125", "7/80"],
        0,
        "7/210 = 1/30 = 1/(2 x 3 x 5). Because of factor 3 in denominator, it is non-terminating repeating.",
        "7/210 = 1/30 के हर में 3 गुणनखंड है, इसलिए इसका दशमलव प्रसार असांत आवर्ती है।"
    ),
    (
        "For positive integers a = x^3 y^2 and b = x y^3 (x, y are primes), what is HCF(a, b)?",
        "यदि दो धनात्मक पूर्णांक a = x^3 y^2 और b = x y^3 हैं (x, y अभाज्य), तो HCF(a, b) क्या होगा?",
        ["x y^2", "x^3 y^3", "x^2 y^2", "x y"],
        ["x y^2", "x^3 y^3", "x^2 y^2", "x y"],
        0,
        "HCF takes the smallest power of each common prime factor: x^1 * y^2.",
        "HCF में उभयनिष्ठ अभाज्य गुणनखंडों की सबसे छोटी घात ली जाती है: x y^2।"
    ),
    (
        "For positive integers a = x^3 y^2 and b = x y^3 (x, y are primes), what is LCM(a, b)?",
        "यदि दो धनात्मक पूर्णांक a = x^3 y^2 और b = x y^3 हैं (x, y अभाज्य), तो LCM(a, b) क्या होगा?",
        ["x^3 y^3", "x y^2", "x^2 y^3", "x^4 y^5"],
        ["x^3 y^3", "x y^2", "x^2 y^3", "x^4 y^5"],
        0,
        "LCM takes the highest power of each prime factor present: x^3 * y^3.",
        "LCM में प्रत्येक अभाज्य गुणनखंड की सबसे बड़ी घात ली जाती है: x^3 y^3।"
    ),
    (
        "If p and q are two distinct prime numbers, then their HCF is:",
        "यदि p और q दो अलग-अलग अभाज्य संख्याएँ हैं, तो उनका HCF कितना होगा?",
        ["1", "p", "q", "pq"],
        ["1", "p", "q", "pq"],
        0,
        "Distinct prime numbers share no common factor except 1, so HCF(p, q) = 1.",
        "दो भिन्न अभाज्य संख्याओं में 1 के अतिरिक्त कोई उभयनिष्ठ गुणनखंड नहीं होता, अतः HCF = 1।"
    ),
]

for item in core_conceptual:
    add_q(*item)

# --- SECTION B: 30 HCF computation questions (Euclid's division algorithm) ---
hcf_pairs = [
    (135, 225), (196, 38220), (867, 255), (96, 404), (26, 91),
    (510, 92), (336, 54), (12, 15), (17, 23), (8, 9),
    (6, 20), (144, 198), (72, 120), (45, 75), (84, 108),
    (56, 88), (65, 117), (126, 156), (252, 594), (306, 657),
    (420, 130), (165, 255), (90, 144), (180, 252), (48, 72),
    (60, 84), (105, 175), (112, 168), (150, 225), (210, 315)
]
for a, b in hcf_pairs:
    ans = math.gcd(a, b)
    cands = distinct_nums(ans, [ans * 2, max(1, ans // 2), ans + 2, ans + 4, 1, 2, 3, 6])
    opts = [str(x) for x in cands]
    add_q(
        f"Using Euclid's division algorithm or prime factorization, what is the HCF of {a} and {b}?",
        f"यूक्लिड विभाजन एल्गोरिथ्म या अभाज्य गुणनखंडन से {a} और {b} का म.स. (HCF) क्या होगा?",
        opts, opts[:], 0,
        f"Both {a} and {b} are divisible by {ans}, and {a//ans} and {b//ans} are co-prime, so HCF = {ans}.",
        f"{a} और {b} दोनों {ans} से विभाज्य हैं और शेष भाग सह-अभाज्य हैं, अतः HCF = {ans}।"
    )

# --- SECTION C: 25 LCM computation questions ---
lcm_pairs = [
    (12, 18), (15, 20), (24, 36), (6, 20), (26, 91),
    (18, 24), (14, 21), (16, 24), (20, 30), (25, 35),
    (28, 42), (32, 48), (36, 45), (40, 60), (45, 60),
    (10, 15), (9, 12), (21, 28), (30, 45), (48, 64),
    (50, 75), (11, 13), (7, 19), (8, 12), (16, 20)
]
for a, b in lcm_pairs:
    ans = (a * b) // math.gcd(a, b)
    cands = distinct_nums(ans, [ans * 2, max(2, ans // 2), a * b if a * b != ans else ans + a, ans + b])
    opts = [str(x) for x in cands]
    add_q(
        f"What is the LCM of {a} and {b}?",
        f"{a} और {b} का ल.स. (LCM) कितना होगा?",
        opts, opts[:], 0,
        f"LCM({a}, {b}) = ({a} x {b}) / HCF({a}, {b}) = {a*b} / {math.gcd(a,b)} = {ans}.",
        f"LCM({a}, {b}) = ({a} x {b}) / {math.gcd(a,b)} = {ans}।"
    )

# --- SECTION D: 25 HCF x LCM = a x b word problems ---
product_cases = [
    (306, 657, 9), (96, 404, 4), (26, 91, 13), (510, 92, 2), (336, 54, 6),
    (144, 198, 18), (72, 120, 24), (45, 75, 15), (84, 108, 12), (56, 88, 8),
    (65, 117, 13), (126, 156, 6), (90, 144, 18), (48, 72, 24), (60, 84, 12),
    (105, 175, 35), (112, 168, 56), (150, 225, 75), (210, 315, 105), (42, 70, 14),
    (36, 60, 12), (24, 40, 8), (54, 90, 18), (64, 96, 32), (80, 120, 40)
]
for a, b, h in product_cases:
    lcm = (a * b) // h
    cands = distinct_nums(lcm, [lcm + h, lcm * 2, max(1, lcm // 2), lcm + 10])
    opts = [str(x) for x in cands]
    add_q(
        f"Given that HCF({a}, {b}) = {h}, find LCM({a}, {b}).",
        f"यदि HCF({a}, {b}) = {h} दिया गया है, तो LCM({a}, {b}) ज्ञात कीजिए।",
        opts, opts[:], 0,
        f"LCM = ({a} x {b}) / {h} = {lcm}.",
        f"LCM = ({a} x {b}) / {h} = {lcm}।"
    )

# --- SECTION E: 25 Find the missing number given HCF, LCM, and one number ---
missing_cases = [
    (12, 360, 60), (15, 450, 75), (18, 360, 90), (24, 240, 48), (14, 210, 42),
    (16, 192, 48), (9, 270, 45), (11, 143, 13), (7, 140, 28), (8, 120, 24),
    (6, 180, 30), (5, 150, 25), (10, 200, 40), (20, 240, 60), (25, 300, 75),
    (13, 195, 39), (17, 255, 51), (19, 285, 57), (21, 210, 42), (22, 220, 44),
    (27, 270, 54), (28, 280, 56), (30, 300, 60), (35, 350, 70), (36, 360, 72)
]
for h, l, a in missing_cases:
    b = (h * l) // a
    cands = distinct_nums(b, [b + h, b + 5, max(1, b // 2), b * 2])
    opts = [str(x) for x in cands]
    add_q(
        f"The HCF of two numbers is {h} and their LCM is {l}. If one number is {a}, find the other number.",
        f"दो संख्याओं का HCF {h} और LCM {l} है। यदि एक संख्या {a} है, तो दूसरी संख्या क्या होगी?",
        opts, opts[:], 0,
        f"Other number = (HCF x LCM) / First number = ({h} x {l}) / {a} = {b}.",
        f"दूसरी संख्या = (HCF x LCM) / पहली संख्या = ({h} x {l}) / {a} = {b}।"
    )

# --- SECTION F: 20 Terminating vs Non-Terminating Decimal Expansion ---
decimal_cases = [
    ("13/3125", True, "3125 = 5^5 (only factor 5)"),
    ("17/8", True, "8 = 2^3 (only factor 2)"),
    ("64/455", False, "455 = 5 x 7 x 13 (contains 7 and 13)"),
    ("15/1600", True, "1600 = 2^6 x 5^2 (only 2 and 5)"),
    ("29/343", False, "343 = 7^3 (contains 7)"),
    ("23/(2^3 x 5^2)", True, "Denominator is 2^3 x 5^2"),
    ("129/(2^2 x 5^7 x 7^5)", False, "Denominator has factor 7^5"),
    ("6/15", True, "6/15 simplifies to 2/5 (denominator 5)"),
    ("35/50", True, "35/50 simplifies to 7/10 = 7/(2 x 5)"),
    ("77/210", False, "77/210 simplifies to 11/30 = 11/(2 x 3 x 5)"),
    ("11/80", True, "80 = 2^4 x 5"),
    ("19/30", False, "30 = 2 x 3 x 5 (has factor 3)"),
    ("7/40", True, "40 = 2^3 x 5"),
    ("17/90", False, "90 = 2 x 3^2 x 5 (has factor 3)"),
    ("21/250", True, "250 = 2 x 5^3"),
    ("31/75", False, "75 = 3 x 5^2 (has factor 3)"),
    ("9/125", True, "125 = 5^3"),
    ("13/21", False, "21 = 3 x 7 (has factors 3 and 7)"),
    ("27/200", True, "200 = 2^3 x 5^2"),
    ("41/140", False, "140 = 2^2 x 5 x 7 (has factor 7)"),
]
for frac, is_term, reason in decimal_cases:
    if is_term:
        opts_en = ["Terminating", "Non-terminating repeating", "Non-terminating non-repeating", "Undefined"]
        opts_hi = ["सांत (Terminating)", "असांत आवर्ती", "असांत अनावर्ती", "अपरिभाषित"]
        exp_en = f"In lowest form, {reason}, so the decimal expansion is terminating."
        exp_hi = f"सरलतम रूप में {reason}, अतः दशमलव प्रसार सांत है।"
    else:
        opts_en = ["Non-terminating repeating", "Terminating", "Non-terminating non-repeating", "Integer"]
        opts_hi = ["असांत आवर्ती (Non-terminating repeating)", "सांत", "असांत अनावर्ती", "पूर्णांक"]
        exp_en = f"In lowest form, {reason}, so the decimal expansion is non-terminating repeating."
        exp_hi = f"सरलतम रूप में {reason}, अतः दशमलव प्रसार असांत आवर्ती है।"
    add_q(
        f"Without long division, state whether the decimal expansion of {frac} is:",
        f"बिना लंबी विभाजन प्रक्रिया के बताइए कि {frac} का दशमलव प्रसार कैसा होगा:",
        opts_en, opts_hi, 0, exp_en, exp_hi
    )

# --- SECTION G: 20 Prime Factorization & Exponent Sum Questions ---
def prime_factors_str(n):
    temp = n
    factors = {}
    d = 2
    while d * d <= temp:
        while temp % d == 0:
            factors[d] = factors.get(d, 0) + 1
            temp //= d
        d += 1
    if temp > 1:
        factors[temp] = factors.get(temp, 0) + 1
    return factors

exp_numbers = [140, 156, 3825, 5005, 7429, 96, 144, 180, 210, 240, 360, 420, 500, 625, 720, 840, 900, 1080, 1260, 1960]
for n in exp_numbers:
    pf = prime_factors_str(n)
    exp_sum = sum(pf.values())
    cands = distinct_nums(exp_sum, [exp_sum + 1, exp_sum + 2, max(1, exp_sum - 1), exp_sum + 3])
    opts = [str(x) for x in cands]
    pf_text = " x ".join(f"{p}^{e}" if e > 1 else f"{p}" for p, e in sorted(pf.items()))
    add_q(
        f"In the prime factorization of {n}, what is the sum of the exponents of all prime factors?",
        f"{n} के अभाज्य गुणनखंडन में सभी अभाज्य गुणनखंडों के घातांकों (exponents) का योगफल कितना है?",
        opts, opts[:], 0,
        f"{n} = {pf_text}. Sum of exponents = {' + '.join(str(e) for _, e in sorted(pf.items()))} = {exp_sum}.",
        f"{n} = {pf_text}। घातांकों का योग = {exp_sum}।"
    )

# --- SECTION H: 15 Decimal Places Before Termination & Euclid Remainder Cases ---
term_places = [
    ("13 / (2^3 x 5^2)", 3),
    ("7 / (2^4 x 5^1)", 4),
    ("23 / (2^2 x 5^5)", 5),
    ("11 / (2^1 x 5^3)", 3),
    ("3 / (2^5 x 5^2)", 5),
    ("9 / (2^6 x 5^3)", 6),
    ("17 / (2^2 x 5^4)", 4),
    ("21 / (2^7 x 5^3)", 7),
    ("31 / (2^3 x 5^4)", 4),
    ("1 / (2^2 x 5^2)", 2),
]
for expr, places in term_places:
    cands = distinct_nums(places, [places + 1, places + 2, max(1, places - 1), places + 3])
    opts = [str(x) for x in cands]
    add_q(
        f"After how many decimal places will the decimal expansion of {expr} terminate?",
        f"{expr} का दशमलव प्रसार कितने दशमलव स्थानों के बाद सांत हो जाएगा?",
        opts, opts[:], 0,
        f"A fraction p/(2^n x 5^m) terminates after max(n, m) decimal places, which here is {places}.",
        f"p/(2^n x 5^m) का दशमलव प्रसार max(n, m) = {places} स्थानों के बाद सांत होता है।"
    )

euclid_cases = [
    (73, 9), (100, 11), (85, 12), (61, 7), (125, 15),
    (95, 8), (147, 13), (214, 17), (305, 19), (412, 23)
]
for a, b in euclid_cases:
    q, r = divmod(a, b)
    cands = distinct_nums(r, [r + 1, max(0, r - 1), q, b - 1])
    opts = [str(x) for x in cands]
    add_q(
        f"In Euclid's division lemma a = bq + r, if a = {a} and b = {b}, what is the remainder r?",
        f"यूक्लिड विभाजन प्रमेयिका a = bq + r में यदि a = {a} और b = {b} है, तो शेषफल r क्या होगा?",
        opts, opts[:], 0,
        f"{a} = {b} x {q} + {r}, so the quotient q = {q} and remainder r = {r}.",
        f"{a} = {b} x {q} + {r}, अतः भागफल q = {q} और शेषफल r = {r}।"
    )

# Verify exact count = 200 and zero duplicates
print("Total questions generated:", len(questions))
assert len(questions) == 200, f"Expected 200, got {len(questions)}"

hashes = set()
for idx, q in enumerate(questions):
    norm = " ".join(q["question_en"].lower().split())
    h = hashlib.sha256(norm.encode("utf-8")).hexdigest()
    assert h not in hashes, f"Duplicate detected at {idx}: {q['question_en']}"
    hashes.add(h)

# Interleave across 10 batches of 20 so every batch has balanced topics
balanced = []
for b in range(20):
    for s in range(10):
        balanced.append(questions[s * 20 + b])

# Deterministically rotate/permute options so correct_index is distributed across 0,1,2,3
for i, q in enumerate(balanced):
    perm = [
        [(0, 1, 2, 3), 0],
        [(1, 0, 2, 3), 1],
        [(2, 1, 0, 3), 2],
        [(3, 1, 2, 0), 3],
        [(1, 2, 0, 3), 2],
        [(2, 0, 3, 1), 1],
        [(3, 2, 1, 0), 3],
    ][i % 7]
    order, new_correct = perm
    # Wait: if original correct is at index 0, find where 0 landed in order:
    new_opts_en = [q["options_en"][idx] for idx in order]
    new_opts_hi = [q["options_hi"][idx] for idx in order]
    q["options_en"] = new_opts_en
    q["options_hi"] = new_opts_hi
    q["correct_index"] = order.index(0)
    q["batch_number"] = (i // 20) + 1

os.makedirs("src/lib", exist_ok=True)
with open("src/lib/seed-math-ch1.json", "w", encoding="utf-8") as f:
    json.dump(balanced, f, ensure_ascii=False, indent=2)

print("Successfully wrote 200 verified unique MCQs in 10 batches of 20 to src/lib/seed-math-ch1.json")
