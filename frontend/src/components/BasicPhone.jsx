
import { useRef, useState } from 'react';
import axios from 'axios';
import './BasicPhone.css';

const API_BASE = '/api/v1';

const EMPTY_FARMER = {
  name: '',
  phone: '',
  village: '',
  district: '',
};

const EMPTY_LISTING = {
  crop: null,
  hub: null,
  grade: '',
  quantity_kg: '',
  asking_price_bdt: '',
  harvest_date: '',
};

const EMPTY_CONVERSION = {
  unit: '',
  amount: '',
  kg: '',
};

const toEnglishDigits = (value) =>
  String(value ?? '')
    .replace(/[০-৯]/g, (digit) =>
      String('০১২৩৪৫৬৭৮৯'.indexOf(digit))
    );

const cleanPhoneNumber = (value) =>
  toEnglishDigits(value).replace(/[\s-]/g, '');

const normalizeChoice = (value) => {
  const answer = toEnglishDigits(value)
    .toLowerCase()
    .replace(/[।,!?;:]/g, ' ')
    .trim();

  const numberWords = {
    // Bengali: 1
    'এক': '1',
    'একটি': '1',
    'একটা': '1',
    'আক': '1',
    'ওয়ান': '1',
    'ওয়ান': '1',

    // Banglish / English: 1
    'ek': '1',
    'ak': '1',
    'one': '1',

    // Bengali: 2
    'দুই': '2',
    'দু': '2',
    'দুইটি': '2',
    'দুইটা': '2',
    'দুয়ি': '2',
    'টু': '2',

    // Banglish / English: 2
    'dui': '2',
    'duy': '2',
    'du': '2',
    'two': '2',
    'tu': '2',

    // Bengali: 3
    'তিন': '3',
    'তিনটি': '3',
    'তিনটা': '3',
    'থ্রি': '3',

    // Banglish / English: 3
    'tin': '3',
    'three': '3',

    // Bengali: 4
    'চার': '4',
    'চারটি': '4',

    // Banglish / English: 4
    'char': '4',
    'four': '4',

    // Bengali: 5
    'পাঁচ': '5',
    'পাচ': '5',

    // Banglish / English: 5
    'pach': '5',
    'panch': '5',
    'five': '5',
  };

  if (/^[1-9]$/.test(answer)) {
    return answer;
  }

  // Check the complete phrase first.
  if (numberWords[answer]) {
    return numberWords[answer];
  }

  // Then check individual words.
  // Example: "এক নম্বর" -> 1, "option two" -> 2.
  const words = answer.split(/\s+/);

  for (const word of words) {
    if (/^[1-9]$/.test(word)) {
      return word;
    }

    if (numberWords[word]) {
      return numberWords[word];
    }
  }

  return answer;
};

export default function BasicPhone() {
  const [dialInput, setDialInput] = useState('');
  const [textAnswer, setTextAnswer] = useState('');

  const multiTapRef = useRef({
    key: '',
    index: 0,
    timer: null,
  });

  const [screen, setScreen] = useState('home');
  const [selectedService, setSelectedService] = useState('');
  const [voiceStatus, setVoiceStatus] = useState('');
  const [voiceAnswer, setVoiceAnswer] = useState('');

  const [currentFarmer, setCurrentFarmer] = useState(null);
  const [farmerPhone, setFarmerPhone] = useState('');
  const [flowStep, setFlowStep] = useState('initial');

  const [farmerAnswers, setFarmerAnswers] = useState(EMPTY_FARMER);
  const [farmerData, setFarmerData] = useState(null);

  const [marketMeta, setMarketMeta] = useState({
    crops: [],
    hubs: [],
  });

  const [listingData, setListingData] = useState(EMPTY_LISTING);

  const [conversionData, setConversionData] = useState(
    EMPTY_CONVERSION
  );

  const recognitionRef = useRef(null);
  const audioRef = useRef(null);

  const menuOptions = {
    '1': 'কৃষক নিবন্ধন',
    '2': 'ফসলের তালিকা',
    '3': 'একক রূপান্তর',
  };

  const textSteps = [
    'registration',
    'registration_phone',
    'village',
    'district',
    'phone',
    'quantity',
    'price',
    'conversion_amount',
  ];

  const numericTextSteps = [
    'registration_phone',
    'phone',
    'quantity',
    'price',
    'conversion_amount',
  ];

  const stopVoice = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch (error) {
        console.warn('Recognition stop:', error);
      }

      recognitionRef.current = null;
    }

    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
  };

  const playPrompt = (filename) => {
    return new Promise((resolve, reject) => {
      const audio = new Audio(`/audio/${filename}.mp3`);
      audioRef.current = audio;

      audio.onended = () => {
        audioRef.current = null;
        resolve();
      };

      audio.onerror = () => {
        audioRef.current = null;
        reject(new Error(`Audio failed: ${filename}`));
      };

      audio.play().catch((error) => {
        audioRef.current = null;
        reject(error);
      });
    });
  };

  // Play the question first, then start listening.
  const askVoiceQuestion = async (filename, onAnswer) => {
    stopVoice();

    try {
      setVoiceStatus('বাংলা প্রশ্ন শোনা যাচ্ছে...');

      try {
        await playPrompt(filename);
      } catch (audioError) {
        console.warn('Prompt audio unavailable:', audioError);
      }

      const SpeechRecognition =
        window.SpeechRecognition ||
        window.webkitSpeechRecognition;

      if (!SpeechRecognition) {
        setVoiceStatus(
          'এই ব্রাউজারে ভয়েস ইনপুট নেই। কিপ্যাড বা লিখে উত্তর দিন।'
        );
        return;
      }

      const recognition = new SpeechRecognition();

      recognition.lang = 'bn-BD';
      recognition.continuous = false;
      recognition.interimResults = false;
      recognition.maxAlternatives = 3;

      recognition.onstart = () => {
        setVoiceStatus('এখন মাইক্রোফোনে আপনার উত্তর বলুন...');
      };

      recognition.onresult = (event) => {
        const answer =
          event.results[0][0].transcript.trim();

        recognitionRef.current = null;
        setVoiceAnswer(answer);
        setVoiceStatus(`আপনার বলা উত্তর: ${answer}`);

        onAnswer(answer);
      };

      recognition.onnomatch = () => {
        setVoiceStatus('উত্তর বোঝা যায়নি। আবার বলুন।');
      };

      recognition.onerror = (event) => {
        console.error('Speech recognition error:', event.error);

        if (
          event.error === 'not-allowed' ||
          event.error === 'service-not-allowed'
        ) {
          setVoiceStatus(
            'মাইক্রোফোন ব্যবহারের অনুমতি দিন।'
          );
        } else if (event.error === 'no-speech') {
          setVoiceStatus(
            'কোনো কথা শোনা যায়নি। আবার বলুন অথবা কিপ্যাড ব্যবহার করুন।'
          );
        } else {
          setVoiceStatus(
            'ভয়েস বোঝা যায়নি। আবার চেষ্টা করুন অথবা লিখে উত্তর দিন।'
          );
        }

        recognitionRef.current = null;
      };

      recognition.onend = () => {
        if (recognitionRef.current === recognition) {
          recognitionRef.current = null;
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (error) {
      console.error('Voice input error:', error);
      setVoiceStatus(
        'ভয়েস চালু করা যায়নি। কিপ্যাড বা লিখে উত্তর দিন।'
      );
    }
  };
  
  // Voice input for crop listing.

  // Voice input for farmer registration fields.
  const startRegistrationVoiceInput = () => {
    stopVoice();

    const SpeechRecognition =
      window.SpeechRecognition ||
      window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setVoiceStatus(
        'এই ব্রাউজারে ভয়েস ইনপুট নেই। Chrome ব্যবহার করুন।'
      );
      return;
    }

    const recognition = new SpeechRecognition();

    recognition.lang = 'bn-BD';
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.maxAlternatives = 3;

    setVoiceStatus('মাইক্রোফোনে আপনার উত্তর বলুন...');

    recognition.onstart = () => {
      setVoiceStatus('এখন আপনার উত্তর বলুন...');
    };

    recognition.onresult = (event) => {
      const spoken = event.results[0][0].transcript.trim();

      let answer = spoken;

      // Convert Bengali digits and clean the phone number.
      if (flowStep === 'registration_phone') {
        answer = cleanPhoneNumber(spoken);
      }

      setTextAnswer(answer);
      setVoiceAnswer(spoken);
      setVoiceStatus(`আপনি বলেছেন: ${spoken}। Call / OK চাপুন।`);

      recognitionRef.current = null;
    };

    recognition.onerror = (event) => {
      console.error('Registration voice error:', event.error);

      recognitionRef.current = null;

      setVoiceStatus(
        event.error === 'not-allowed'
          ? 'মাইক্রোফোন ব্যবহারের অনুমতি দিন।'
          : 'কথা বোঝা যায়নি। আবার চেষ্টা করুন।'
      );
    };

    recognition.onend = () => {
      if (recognitionRef.current === recognition) {
        recognitionRef.current = null;
      }
    };

    recognitionRef.current = recognition;

    try {
      recognition.start();
    } catch (error) {
      console.error(error);
      recognitionRef.current = null;
      setVoiceStatus('মাইক্রোফোন চালু করা যায়নি।');
    }
  };

  // The farmer speaks, checks the recognized answer, and presses Call / OK.
  const startCropVoiceInput = () => {
    stopVoice();

    const SpeechRecognition =
      window.SpeechRecognition ||
      window.webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setVoiceStatus(
        'এই ব্রাউজারে ভয়েস ইনপুট নেই। Chrome ব্যবহার করুন অথবা কিপ্যাড ব্যবহার করুন।'
      );
      return;
    }

    const recognition = new SpeechRecognition();

    recognition.lang = 'bn-BD';
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.maxAlternatives = 3;

    setVoiceAnswer('');
    setVoiceStatus('মাইক্রোফোনে আপনার উত্তর বলুন...');

    recognition.onresult = (event) => {
      const alternatives = Array.from(event.results[0] || []).map(
        (item) => item.transcript.trim()
      );

      // Prefer an alternative that contains a recognizable number word.
      const spoken =
        alternatives.find(
          (item) => /^[1-9]$/.test(normalizeChoice(item))
        ) || alternatives[0] || '';

      const normalized = spoken.toLowerCase();

      recognitionRef.current = null;
      setVoiceAnswer(spoken);

      // Crop name: match the spoken name with database crops.
      if (flowStep === 'crop') {
        // First try to understand a spoken option number.
        const spokenChoice = normalizeChoice(spoken);
        const choiceIndex = Number(spokenChoice) - 1;

        let index = -1;

        if (
          /^[1-9]$/.test(spokenChoice) &&
          choiceIndex >= 0 &&
          choiceIndex < marketMeta.crops.length
        ) {
          index = choiceIndex;
        } else {
          // If no option number was recognized, try matching the crop name.
          index = marketMeta.crops.findIndex((crop) => {
            const englishName = String(crop.name || '').toLowerCase();
            const banglaName = String(crop.bangla_name || '').toLowerCase();

            return (
              normalized.includes(englishName) ||
              normalized.includes(banglaName) ||
              englishName.includes(normalized) ||
              banglaName.includes(normalized)
            );
          });
        }

        if (index >= 0) {
          setDialInput(String(index + 1));

          setVoiceStatus(
            `আপনি বলেছেন: ${spoken}। ${
              index + 1
            } নম্বর ফসল নির্বাচন করা হয়েছে। Call / OK চাপুন।`
          );
        } else {
          setVoiceStatus(
            `আপনি বলেছেন: ${spoken}। ফসলটি বোঝা যায়নি। আবার বলুন অথবা নম্বর ব্যবহার করুন।`
          );
        }

        return;
      }

      // Collection hub: match the spoken hub name or district.
     if (flowStep === 'hub') {
      const spokenChoice = normalizeChoice(spoken);
      const choiceIndex = Number(spokenChoice) - 1;

      let index = -1;

      if (
        /^[1-9]$/.test(spokenChoice) &&
        choiceIndex >= 0 &&
        choiceIndex < marketMeta.hubs.length
      ) {
        index = choiceIndex;
      } else {
        // If no option number was recognized, match the hub name or district.
        index = marketMeta.hubs.findIndex((hub) => {
          const hubName = String(hub.name || '').toLowerCase();
          const district = String(hub.district || '').toLowerCase();

          return (
            normalized.includes(hubName) ||
            normalized.includes(district) ||
            hubName.includes(normalized) ||
            district.includes(normalized)
          );
        });
      }

      if (index >= 0) {
        setDialInput(String(index + 1));

        setVoiceStatus(
          `আপনি বলেছেন: ${spoken}। ${
            index + 1
          } নম্বর হাব নির্বাচন করা হয়েছে। Call / OK চাপুন।`
        );
      } else {
        setVoiceStatus(
          `আপনি বলেছেন: ${spoken}। হাবটি বোঝা যায়নি। আবার বলুন অথবা নম্বর ব্যবহার করুন।`
        );
      }

      return;
    }

      // Grade: recognize A, B or C.
      if (flowStep === 'grade') {
        const spokenChoice = normalizeChoice(spoken);
        const normalizedGrade = normalized.trim().toLowerCase();

        let gradeNumber = '';

        if (
          ['1', '2', '3'].includes(spokenChoice)
        ) {
          gradeNumber = spokenChoice;
        } else if (
          ['a', 'এ', 'এ গ্রেড', 'grade a', 'গ্রেড এ'].includes(normalizedGrade)
        ) {
          gradeNumber = '1';
        } else if (
          ['b', 'বি', 'বি গ্রেড', 'grade b', 'গ্রেড বি'].includes(normalizedGrade)
        ) {
          gradeNumber = '2';
        } else if (
          ['c', 'সি', 'সি গ্রেড', 'grade c', 'গ্রেড সি'].includes(normalizedGrade)
        ) {
          gradeNumber = '3';
        }

        if (gradeNumber) {
          setDialInput(gradeNumber);

          setVoiceStatus(
            `আপনি বলেছেন: ${spoken}। ${gradeNumber} নম্বর গ্রেড নির্বাচন করা হয়েছে। Call / OK চাপুন।`
          );
        } else {
          setVoiceStatus(
            'A, B অথবা C গ্রেড বলুন। অথবা ১, ২, ৩ বলুন।'
          );
        }

        return;
      }
      // Quantity and price: put recognized numbers in the text field.
      // Quantity and price: put recognized numbers in the text field.
      if (flowStep === 'quantity' || flowStep === 'price') {
        const convertedSpeech = toEnglishDigits(spoken)
          .replace(/,/g, '')
          .trim();

        // Extract the first complete number.
        const numericMatch = convertedSpeech.match(
          /(?:^|\s)([0-9]+(?:\.[0-9]+)?)(?=\s|$)/
        );

        if (numericMatch) {
          const recognizedNumber = numericMatch[1];

          setTextAnswer(recognizedNumber);

          setVoiceStatus(
            `আপনি বলেছেন: ${spoken}। প্রাপ্ত সংখ্যা: ${recognizedNumber}। Call / OK চাপুন।`
          );
        } else {
          setVoiceStatus(
            `আপনি বলেছেন: ${spoken}। সংখ্যা বোঝা যায়নি। আবার বলুন অথবা লিখুন।`
          );
        }

        return;
      }
    };

    recognition.onerror = (event) => {
      console.error('Crop voice input error:', event.error);
      recognitionRef.current = null;

      if (
        event.error === 'not-allowed' ||
        event.error === 'service-not-allowed'
      ) {
        setVoiceStatus(
          'মাইক্রোফোনের অনুমতি দিন। ব্রাউজারের microphone permission পরীক্ষা করুন।'
        );
      } else if (event.error === 'no-speech') {
        setVoiceStatus(
          'কোনো কথা শোনা যায়নি। আবার মাইক্রোফোন চাপুন।'
        );
      } else {
        setVoiceStatus(
          'ভয়েস বোঝা যায়নি। আবার চেষ্টা করুন অথবা কিপ্যাড ব্যবহার করুন।'
        );
      }
    };

    recognition.onend = () => {
      if (recognitionRef.current === recognition) {
        recognitionRef.current = null;
      }
    };

    recognitionRef.current = recognition;

    try {
      recognition.start();
    } catch (error) {
      console.error(error);
      recognitionRef.current = null;
      setVoiceStatus('মাইক্রোফোন চালু করা যায়নি। আবার চেষ্টা করুন।');
    }
  };

  // Load crops and hubs from the database.
  const beginCropListing = async () => {
    stopVoice();

    try {
      setVoiceStatus(
        'ফসল ও সংগ্রহ কেন্দ্রের তালিকা আনা হচ্ছে...'
      );

      const response = await axios.get(
        `${API_BASE}/market/meta`
      );

      const data = response.data.data;
      const crops = data.crops || [];
      const hubs = (data.hubs || []).filter(
        (hub) => hub.is_active === true
      );

      if (crops.length === 0) {
        setVoiceStatus('ডাটাবেজে কোনো ফসল পাওয়া যায়নি।');
        return;
      }

      if (hubs.length === 0) {
        setVoiceStatus(
          'কোনো সক্রিয় সংগ্রহ কেন্দ্র পাওয়া যায়নি।'
        );
        return;
      }

      setMarketMeta({ crops, hubs });
      setListingData({ ...EMPTY_LISTING });
      setTextAnswer('');
      setDialInput('');
      setVoiceAnswer('');
      setFlowStep('crop');

      setVoiceStatus(
        'নিচের তালিকা থেকে ফসল নির্বাচন করুন।'
      );

      playPrompt('ask_crop').catch(() => {});
    } catch (error) {
      console.error('Market metadata error:', error);

      setVoiceStatus(
        error.response?.data?.message ||
        'ফসলের তালিকা লোড করা যায়নি। সার্ভার পরীক্ষা করুন।'
      );
    }
  };

  // Start the voice call in the correct order.
  const startVoiceCall = async () => {
    stopVoice();

    setScreen('voice');
    setVoiceAnswer('');
    setVoiceStatus('কল শুরু হচ্ছে...');
    setFlowStep('initial');
    setCurrentFarmer(null);
    setFarmerPhone('');
    setFarmerData(null);
    setTextAnswer('');
    setDialInput('');

    setFarmerAnswers({ ...EMPTY_FARMER });

    try {
      await playPrompt('welcome');
    } catch (error) {
      console.warn('Welcome audio unavailable:', error);
    }

    askVoiceQuestion('registered_check', (answer) => {
      const choice = normalizeChoice(answer);

      if (choice === '1') {
        setFlowStep('phone');
        setTextAnswer('');

        askVoiceQuestion(
          'ask_phone',
          verifyRegisteredFarmer
        );
      } else if (choice === '2') {
        const emptyAnswers = { ...EMPTY_FARMER };

        setFarmerAnswers(emptyAnswers);
        setFlowStep('registration');
        setTextAnswer('');

        askVoiceQuestion('ask_name', (nextAnswer) =>
          handleRegistrationAnswer(
            nextAnswer,
            'registration',
            emptyAnswers
          )
        );
      } else {
        setFlowStep('initial');
        setVoiceStatus(
          'উত্তর বোঝা যায়নি। নিবন্ধিত হলে ১, নতুন হলে ২ বলুন।'
        );
      }
    });
  };

  // Handle farmer registration answers.
  const handleRegistrationAnswer = async (
    answer,
    step = flowStep,
    answersSoFar = farmerAnswers
  ) => {
    const rawValue = String(answer ?? '').trim();

    const value =
      step === 'registration_phone'
        ? cleanPhoneNumber(rawValue)
        : rawValue;

    if (!value) {
      setVoiceStatus('উত্তর পাওয়া যায়নি। আবার চেষ্টা করুন।');
      return;
    }

    if (
      step === 'registration_phone' &&
      !/^01[0-9]{9}$/.test(value)
    ) {
      setVoiceStatus('সঠিক ১১ সংখ্যার মোবাইল নম্বর দিন.');

      askVoiceQuestion('ask_phone', (nextAnswer) =>
        handleRegistrationAnswer(
          nextAnswer,
          step,
          answersSoFar
        )
      );

      return;
    }

    const steps = {
      registration: {
        field: 'name',
        next: 'registration_phone',
        prompt: 'ask_phone',
      },
      registration_phone: {
        field: 'phone',
        next: 'village',
        prompt: 'ask_village',
      },
      village: {
        field: 'village',
        next: 'district',
        prompt: 'ask_district',
      },
    };

    if (steps[step]) {
      const { field, next, prompt } = steps[step];

      const updatedAnswers = {
        ...answersSoFar,
        [field]: value,
      };

      setFarmerAnswers(updatedAnswers);
      setFlowStep(next);
      setTextAnswer('');

      askVoiceQuestion(prompt, (nextAnswer) =>
        handleRegistrationAnswer(
          nextAnswer,
          next,
          updatedAnswers
        )
      );

      return;
    }

    if (step === 'district') {
      const updatedAnswers = {
        ...answersSoFar,
        district: value,
      };

      setFarmerAnswers(updatedAnswers);

      try {
        setVoiceStatus(
          'আপনার নিবন্ধন সংরক্ষণ করা হচ্ছে...'
        );

        const response = await axios.post(
          `${API_BASE}/farmers/register`,
          {
            ...updatedAnswers,
            registration_method: 'VOICE',
          }
        );

        const farmer = response.data.data;

        setCurrentFarmer(farmer || null);
        setFarmerData(updatedAnswers);

        setVoiceStatus(
          'আপনার কৃষক নিবন্ধন সফল হয়েছে।'
        );

        try {
          await playPrompt('registration_success');
        } catch (error) {
          console.warn(error);
        }

        setFlowStep('continue_listing');

        askVoiceQuestion(
          'ask_continue_listing',
          handleContinueListingAnswer
        );
      } catch (error) {
        console.error('Farmer registration error:', error);

        setVoiceStatus(
          error.response?.data?.message ||
          'নিবন্ধন করা যায়নি। আবার চেষ্টা করুন।'
        );
      }
    }
  };

  const handleContinueListingAnswer = (answer) => {
    const choice = normalizeChoice(answer);

    if (
      choice === '1' ||
      ['হ্যাঁ', 'জি', 'হ্যাঁ চাই'].includes(answer.trim())
    ) {
      beginCropListing();
    } else if (
      choice === '2' ||
      ['না', 'নাহ'].includes(answer.trim())
    ) {
      setFlowStep('completed');
      setVoiceStatus('ধন্যবাদ। কল শেষ হয়েছে।');
    } else {
      setVoiceStatus('ফসলের তালিকা করতে ১, না হলে ২ বলুন।');

      askVoiceQuestion(
        'ask_continue_listing',
        handleContinueListingAnswer
      );
    }
  };

  // Verify an already registered farmer.
  const verifyRegisteredFarmer = async (phone) => {
    const cleanPhone = cleanPhoneNumber(phone);

    if (!/^01[0-9]{9}$/.test(cleanPhone)) {
      setVoiceStatus(
        'সঠিক ১১ সংখ্যার মোবাইল নম্বর লিখুন বা বলুন।'
      );

      askVoiceQuestion('try_again', verifyRegisteredFarmer);
      return;
    }

    try {
      setVoiceStatus(
        'আপনার নিবন্ধন যাচাই করা হচ্ছে...'
      );

      const response = await axios.get(
        `${API_BASE}/farmers/check/${encodeURIComponent(cleanPhone)}`
      );

      const farmer = response.data.data;

      setCurrentFarmer(farmer);
      setFarmerPhone(cleanPhone);
      setVoiceAnswer(`নিবন্ধিত: ${farmer.name}`);

      setVoiceStatus(
        'আপনার নিবন্ধন পাওয়া গেছে।'
      );

      setFlowStep('continue_listing');

      askVoiceQuestion(
        'ask_continue_listing',
        handleContinueListingAnswer
      );
    } catch (error) {
      if (error.response?.status === 404) {
        setVoiceStatus(
          'এই নম্বরে কোনো নিবন্ধন পাওয়া যায়নি।'
        );
        setVoiceAnswer('নিবন্ধন পাওয়া যায়নি।');
        setFlowStep('phone_not_found');
      } else {
        console.error(error);
        setVoiceStatus(
          'সার্ভারের সাথে যোগাযোগ করা যায়নি।'
        );
      }
    }
  };

  // Phone keypad input.
  const handleKeyPress = (key) => {
    if (screen === 'voice') {
      if (textSteps.includes(flowStep)) {
        if (/^[0-9]$/.test(key)) {
          if (numericTextSteps.includes(flowStep)) {
            setTextAnswer((previous) => previous + key);
            return;
          }
        }

        if (
          ['registration', 'village', 'district'].includes(flowStep)
        ) {
          const letters = {
            '1': '.,?!1',
            '2': 'abc2',
            '3': 'def3',
            '4': 'ghi4',
            '5': 'jkl5',
            '6': 'mno6',
            '7': 'pqrs7',
            '8': 'tuv8',
            '9': 'wxyz9',
            '0': ' ',
          };

          const characters = letters[key];
          if (!characters) return;

          const previous = multiTapRef.current;

          if (previous.timer) {
            clearTimeout(previous.timer);
          }

          if (previous.key === key) {
            const nextIndex =
              (previous.index + 1) % characters.length;

            multiTapRef.current = {
              key,
              index: nextIndex,
              timer: null,
            };

            setTextAnswer((text) =>
              text.slice(0, -1) + characters[nextIndex]
            );
          } else {
            multiTapRef.current = {
              key,
              index: 0,
              timer: null,
            };

            setTextAnswer((text) => text + characters[0]);
          }

          multiTapRef.current.timer = setTimeout(() => {
            multiTapRef.current = {
              key: '',
              index: 0,
              timer: null,
            };
          }, 1000);

          return;
        }
      }
    }

    setDialInput((previous) => previous + key);
  };

  // Save the selected crop listing.
  const submitListing = async () => {
    try {
      console.log('Current farmer object:', currentFarmer);

      const farmerId = currentFarmer?._id;

      if (!farmerId) {
        setVoiceStatus(
          'কৃষকের MongoDB ID পাওয়া যায়নি। Farmer response পরীক্ষা করুন।'
        );
        return;
      }

      if (
        !listingData.crop?._id ||
        !listingData.hub?._id ||
        !listingData.grade
      ) {
        setVoiceStatus(
          'ফসল, হাব এবং গ্রেড নির্বাচন সম্পূর্ণ করুন।'
        );
        return;
      }

      setVoiceStatus(
        'আপনার ফসলের তালিকা সংরক্ষণ করা হচ্ছে...'
      );

      const payload = {
        farmerId,
        cropId: listingData.crop._id,
        hubId: listingData.hub._id,
        grade: listingData.grade,
        quantity_kg: Number(listingData.quantity_kg),
        asking_price_bdt: Number(
          listingData.asking_price_bdt
        ),
        harvest_date: listingData.harvest_date,
      };

      const response = await axios.post(
        `${API_BASE}/market/listings`,
        payload
      );

      console.log('Listing created:', response.data);

      setFlowStep('listing_success');
      setVoiceStatus(
        'আপনার ফসলের তালিকা সফলভাবে তৈরি হয়েছে!'
      );

      setVoiceAnswer(
        `${listingData.crop.name} - ${listingData.quantity_kg} KG`
      );

      playPrompt('listing_success').catch(() => {});
    } catch (error) {
      console.error('Listing error:', error);

      setVoiceStatus(
        error.response?.data?.message ||
        'ফসলের তালিকা তৈরি করা যায়নি। আবার চেষ্টা করুন।'
      );
    }
  };

  // Main Call / OK button.
  const handleCall = () => {
    if (screen === 'home') {
      if (dialInput === '*123#') {
        setScreen('menu');
      } else if (dialInput === '*234#') {
        startVoiceCall();
      } else {
        setScreen('invalid');
      }

      setDialInput('');
      return;
    }

    if (screen === 'menu') {
      const option = dialInput.trim();
      setDialInput('');

      if (option === '1') {
        startVoiceCall();
        return;
      }

      if (option === '2') {
        setSelectedService('ফসলের তালিকা');
        setScreen('voice');
        setFlowStep('phone');
        setTextAnswer('');
        setVoiceStatus(
          'আপনার নিবন্ধিত মোবাইল নম্বর লিখুন।'
        );

        askVoiceQuestion(
          'ask_phone',
          verifyRegisteredFarmer
        );

        return;
      }

      if (option === '3') {
        setSelectedService('একক রূপান্তর');
        setScreen('voice');
        setFlowStep('conversion_unit');
        setTextAnswer('');
        setDialInput('');
        setVoiceAnswer('');
        setConversionData({ ...EMPTY_CONVERSION });
        setVoiceStatus(
          'রূপান্তর করতে একক নির্বাচন করুন।'
        );

        return;
      }

      setScreen('invalid');
      return;
    }

    if (screen !== 'voice') return;

    stopVoice();

    const answer = textSteps.includes(flowStep)
      ? textAnswer.trim()
      : dialInput.trim();

    setDialInput('');
    setTextAnswer('');

    // Initial registered/new farmer selection.
    if (flowStep === 'initial') {
      const choice = normalizeChoice(answer);

      if (choice === '1') {
        setFlowStep('phone');

        askVoiceQuestion(
          'ask_phone',
          verifyRegisteredFarmer
        );
      } else if (choice === '2') {
        const emptyAnswers = { ...EMPTY_FARMER };

        setFarmerAnswers(emptyAnswers);
        setFlowStep('registration');

        askVoiceQuestion('ask_name', (nextAnswer) =>
          handleRegistrationAnswer(
            nextAnswer,
            'registration',
            emptyAnswers
          )
        );
      } else {
        setVoiceStatus(
          'নিবন্ধিত হলে ১, নতুন কৃষক হলে ২ চাপুন।'
        );
      }

      return;
    }

    if (flowStep === 'phone') {
      verifyRegisteredFarmer(answer);
      return;
    }

    if (
      [
        'registration',
        'registration_phone',
        'village',
        'district',
      ].includes(flowStep)
    ) {
      handleRegistrationAnswer(
        answer,
        flowStep,
        farmerAnswers
      );
      return;
    }

    if (flowStep === 'phone_not_found') {
      const choice = normalizeChoice(answer);

      if (choice === '1') {
        const emptyAnswers = { ...EMPTY_FARMER };

        setFarmerAnswers(emptyAnswers);
        setFlowStep('registration');

        askVoiceQuestion('ask_name', (nextAnswer) =>
          handleRegistrationAnswer(
            nextAnswer,
            'registration',
            emptyAnswers
          )
        );
      } else if (choice === '2') {
        setFlowStep('completed');
        setVoiceStatus('ধন্যবাদ। কল শেষ হয়েছে।');
      } else {
        setVoiceStatus(
          'নতুন নিবন্ধন করতে ১ অথবা কল শেষ করতে ২ চাপুন।'
        );
      }

      return;
    }

    if (flowStep === 'continue_listing') {
      handleContinueListingAnswer(answer);
      return;
    }

    // Crop selection from database options.
    if (flowStep === 'crop') {
      const index = Number(normalizeChoice(answer)) - 1;
      const crop = marketMeta.crops[index];

      if (!crop) {
        setVoiceStatus(
          'সঠিক ফসল নির্বাচন করুন। তালিকার নম্বর চাপুন।'
        );
        return;
      }

      setListingData((previous) => ({
        ...previous,
        crop,
      }));

      setVoiceAnswer(
        crop.bangla_name || crop.name
      );

      setFlowStep('quantity');
      setVoiceStatus('ফসলের পরিমাণ KG-তে লিখুন।');
      playPrompt('ask_quantity').catch(() => {});
      return;
    }

    // Quantity in KG.
    if (flowStep === 'quantity') {
      const value = toEnglishDigits(answer);

      if (
        !/^[0-9]+(\.[0-9]+)?$/.test(value) ||
        Number(value) <= 0
      ) {
        setVoiceStatus('সঠিক পরিমাণ KG-তে লিখুন।');
        return;
      }

      setListingData((previous) => ({
        ...previous,
        quantity_kg: value,
      }));

      setFlowStep('hub');
      setVoiceStatus(
        'নিচের তালিকা থেকে সংগ্রহ কেন্দ্র নির্বাচন করুন।'
      );

      playPrompt('ask_hub').catch(() => {});
      return;
    }

    // Hub selection from database options.
    if (flowStep === 'hub') {
      const index = Number(normalizeChoice(answer)) - 1;
      const hub = marketMeta.hubs[index];

      if (!hub) {
        setVoiceStatus(
          'সঠিক সংগ্রহ কেন্দ্রের নম্বর নির্বাচন করুন।'
        );
        return;
      }

      setListingData((previous) => ({
        ...previous,
        hub,
      }));

      setVoiceAnswer(hub.name);
      setFlowStep('grade');

      setVoiceStatus(
        'ফসলের গ্রেড নির্বাচন করুন: ১=A, ২=B, ৩=C।'
      );

      playPrompt('ask_grade').catch(() => {});
      return;
    }

    // Grade selection.
    if (flowStep === 'grade') {
      const grades = {
        '1': 'A',
        '2': 'B',
        '3': 'C',
      };

      const grade = grades[normalizeChoice(answer)];

      if (!grade) {
        setVoiceStatus(
          'গ্রেড নির্বাচন করুন: ১=A, ২=B, ৩=C।'
        );
        return;
      }

      setListingData((previous) => ({
        ...previous,
        grade,
      }));

      setFlowStep('price');
      setVoiceStatus('প্রতি KG-এর দাম BDT-তে লিখুন।');
      playPrompt('ask_price').catch(() => {});
      return;
    }

    // Price per KG.
    if (flowStep === 'price') {
      const value = toEnglishDigits(answer);

      if (
        !/^[0-9]+(\.[0-9]+)?$/.test(value) ||
        Number(value) <= 0
      ) {
        setVoiceStatus('সঠিক দাম লিখুন।');
        return;
      }

      setListingData((previous) => ({
        ...previous,
        asking_price_bdt: value,
      }));

      setFlowStep('date');
      setVoiceStatus(
        'ফসল সংগ্রহের তারিখ নির্বাচন করুন।'
      );

      playPrompt('ask_date').catch(() => {});
      return;
    }

    // Harvest date.
    if (flowStep === 'date') {
      if (!listingData.harvest_date) {
        setVoiceStatus('তারিখ নির্বাচন করুন।');
        return;
      }

      setFlowStep('confirm');
      setVoiceStatus(
        'আপনার ফসলের তথ্য যাচাই করে ১ চাপুন।'
      );

      playPrompt('confirm_listing').catch(() => {});
      return;
    }

    // Final listing confirmation.
    if (flowStep === 'confirm') {
      const choice = normalizeChoice(answer);

      if (choice === '1') {
        submitListing();
      } else if (choice === '2') {
        beginCropListing();
      } else {
        setVoiceStatus(
          'তালিকা নিশ্চিত করতে ১ অথবা নতুন করে শুরু করতে ২ চাপুন।'
        );
      }

      return;
    }

    // Unit conversion: choose unit.
    if (flowStep === 'conversion_unit') {
      const units = {
        '1': { name: 'মন', factor: 37.324 },
        '2': { name: 'টন', factor: 1000 },
        '3': { name: 'গ্রাম', factor: 0.001 },
      };

      const selectedUnit =
        units[normalizeChoice(answer)];

      if (!selectedUnit) {
        setVoiceStatus(
          'একক নির্বাচন করুন: ১=মন, ২=টন, ৩=গ্রাম।'
        );
        return;
      }

      setConversionData({
        unit: selectedUnit.name,
        amount: '',
        kg: '',
      });

      setFlowStep('conversion_amount');
      setTextAnswer('');

      setVoiceStatus(
        `${selectedUnit.name}-এর পরিমাণ লিখুন।`
      );

      return;
    }

    // Unit conversion: enter amount and calculate KG.
    if (flowStep === 'conversion_amount') {
      const value = toEnglishDigits(answer);

      if (
        !/^[0-9]+(\.[0-9]+)?$/.test(value) ||
        Number(value) <= 0
      ) {
        setVoiceStatus('সঠিক পরিমাণ লিখুন।');
        return;
      }

      const factors = {
        মন: 37.324,
        টন: 1000,
        গ্রাম: 0.001,
      };

      const amount = Number(value);
      const kg = amount * factors[conversionData.unit];

      setConversionData((previous) => ({
        ...previous,
        amount: value,
        kg: kg.toFixed(3),
      }));

      setFlowStep('conversion_result');
      setVoiceStatus('একক রূপান্তর সম্পন্ন হয়েছে।');
      return;
    }

    // Conversion result actions.
    if (flowStep === 'conversion_result') {
      const choice = normalizeChoice(answer);

      if (choice === '1') {
        setConversionData({ ...EMPTY_CONVERSION });
        setFlowStep('conversion_unit');
        setVoiceStatus('আবার একক নির্বাচন করুন।');
      } else if (choice === '2') {
        setScreen('menu');
        setFlowStep('initial');
        setDialInput('');
        setTextAnswer('');
        setVoiceStatus('');
      } else {
        setVoiceStatus(
          'আবার রূপান্তরের জন্য ১ অথবা মেনুতে ফেরার জন্য ২ চাপুন।'
        );
      }

      return;
    }

    if (flowStep === 'listing_success') {
      setVoiceStatus(
        'আপনার ফসলের তালিকা তৈরি হয়েছে। ধন্যবাদ।'
      );
      return;
    }

    setVoiceStatus('বর্তমান প্রশ্নের উত্তর দিন।');
  };

  const handleBack = () => {
    stopVoice();

    if (multiTapRef.current.timer) {
      clearTimeout(multiTapRef.current.timer);
    }

    setScreen('home');
    setDialInput('');
    setTextAnswer('');
    setSelectedService('');
    setVoiceAnswer('');
    setVoiceStatus('');

    setFlowStep('initial');
    setCurrentFarmer(null);
    setFarmerPhone('');
    setFarmerData(null);
    setFarmerAnswers({ ...EMPTY_FARMER });
    setListingData({ ...EMPTY_LISTING });
    setConversionData({ ...EMPTY_CONVERSION });

    multiTapRef.current = {
      key: '',
      index: 0,
      timer: null,
    };
  };

  const isTextEntry = textSteps.includes(flowStep);

  return (
    <div className="basic-phone-page">
      <div className="nokia-phone">
        <div className="phone-brand">NOKIA</div>

        <div className="phone-screen">
          {screen === 'home' && (
            <>
              <div className="screen-status">
                Network ●●●● Battery ▰
              </div>
              <h3>কৃষি সংযোগ</h3>
              <p>স্বাগতম!</p>
              <p>কোড লিখুন:</p>
              <div className="dial-display">
                {dialInput || ' '}
              </div>
              <p className="screen-hint">
                *123# অথবা *234#
              </p>
            </>
          )}

          {screen === 'menu' && (
            <>
              <h3>কৃষি সংযোগ</h3>
              <p>প্রধান মেনু</p>

              {Object.entries(menuOptions).map(
                ([number, name]) => (
                  <p key={number}>
                    {number}. {name}
                  </p>
                )
              )}

              <div className="dial-display">
                নির্বাচন: {dialInput || '_'}
              </div>

              <p>নম্বর লিখে OK চাপুন।</p>
            </>
          )}

          {screen === 'voice' && (
            <>
              <h3>
                {flowStep.startsWith('conversion')
                  ? 'একক রূপান্তর'
                  : 'বাংলা ভয়েস কল'}
              </h3>

              {flowStep === 'initial' && (
                <p>
                  আগে নিবন্ধিত হলে ১, নতুন কৃষক হলে ২ চাপুন।
                </p>
              )}

              {flowStep === 'registration' && (
                <p>কৃষক নিবন্ধন: আপনার নাম লিখুন</p>
              )}

              {flowStep === 'registration_phone' && (
                <p>কৃষক নিবন্ধন: মোবাইল নম্বর লিখুন</p>
              )}

              {flowStep === 'village' && (
                <p>কৃষক নিবন্ধন: গ্রামের নাম লিখুন</p>
              )}

              {flowStep === 'district' && (
                <p>কৃষক নিবন্ধন: জেলার নাম লিখুন</p>
              )}

              {flowStep === 'phone' && (
                <p>নিবন্ধিত মোবাইল নম্বর লিখুন</p>
              )}

              {flowStep === 'phone_not_found' && (
                <>
                  <p>এই নম্বরে নিবন্ধন পাওয়া যায়নি।</p>
                  <p>নতুন নিবন্ধন করতে ১ চাপুন।</p>
                  <p>কল শেষ করতে ২ চাপুন।</p>
                </>
              )}

              {flowStep === 'continue_listing' && (
                <>
                  <p>ফসলের তালিকা তৈরি করতে ১ চাপুন।</p>
                  <p>কল শেষ করতে ২ চাপুন।</p>
                </>
              )}

              {flowStep === 'crop' && (
                <>
                  <p>
                    কোন ফসল বিক্রি করতে চান? নম্বর নির্বাচন করুন:
                  </p>

                  {marketMeta.crops.map((crop, index) => (
                    <p key={crop._id}>
                      {index + 1}. {crop.bangla_name || crop.name}
                    </p>
                  ))}
                </>
              )}

              {flowStep === 'quantity' && (
                <p>ফসলের পরিমাণ KG-তে লিখুন</p>
              )}

              {flowStep === 'hub' && (
                <>
                  <p>কোন সংগ্রহ কেন্দ্রে ফসল দেবেন?</p>

                  {marketMeta.hubs.map((hub, index) => (
                    <p key={hub._id}>
                      {index + 1}. {hub.name} ({hub.district})
                    </p>
                  ))}
                </>
              )}

              {flowStep === 'grade' && (
                <>
                  <p>ফসলের গ্রেড নির্বাচন করুন:</p>
                  <p>1. A</p>
                  <p>2. B</p>
                  <p>3. C</p>
                </>
              )}

              {flowStep === 'price' && (
                <p>প্রতি KG-এর দাম BDT-তে লিখুন</p>
              )}

              {flowStep === 'date' && (
                <p>ফসল সংগ্রহের তারিখ নির্বাচন করুন</p>
              )}

              {flowStep === 'confirm' && (
                <>
                  <p>আপনার ফসলের তথ্য:</p>
                  <p>
                    ফসল: {listingData.crop?.bangla_name || listingData.crop?.name}
                  </p>
                  <p>পরিমাণ: {listingData.quantity_kg} KG</p>
                  <p>সংগ্রহ কেন্দ্র: {listingData.hub?.name}</p>
                  <p>গ্রেড: {listingData.grade}</p>
                  <p>
                    দাম: {listingData.asking_price_bdt} BDT/KG
                  </p>
                  <p>তারিখ: {listingData.harvest_date}</p>
                  <p>১. নিশ্চিত করুন</p>
                  <p>২. নতুন করে শুরু করুন</p>
                </>
              )}

              {flowStep === 'conversion_unit' && (
                <>
                  <p>কোন এককে রূপান্তর করতে চান?</p>
                  <p>1. মন</p>
                  <p>2. টন</p>
                  <p>3. গ্রাম</p>
                  <p>নম্বর লিখে OK চাপুন।</p>
                </>
              )}

              {flowStep === 'conversion_amount' && (
                <p>
                  {conversionData.unit}-এর পরিমাণ লিখুন:
                </p>
              )}

              {flowStep === 'conversion_result' && (
                <>
                  <p>রূপান্তরের ফলাফল:</p>
                  <p>
                    {conversionData.amount} {conversionData.unit}
                  </p>
                  <h3>{conversionData.kg} KG</h3>
                  <p>১. আবার রূপান্তর করুন</p>
                  <p>২. প্রধান মেনুতে ফিরুন</p>
                </>
              )}

              {flowStep === 'completed' && (
                <p>আপনার কাজ সম্পন্ন হয়েছে। ধন্যবাদ।</p>
              )}

              {flowStep === 'listing_success' && (
                <p>
                  আপনার ফসলের তালিকা সফলভাবে তৈরি হয়েছে!
                </p>
              )}

              {!isTextEntry && (
                <div className="dial-display">
                  নির্বাচন: {dialInput || voiceAnswer || '_'}
                </div>
              )}

              {isTextEntry && (
                <input
                  type="text"
                  value={textAnswer}
                  onChange={(e) => {
                    if (numericTextSteps.includes(flowStep)) {
                      setTextAnswer(
                        toEnglishDigits(e.target.value).replace(/[^0-9.]/g, '')
                      );
                    } else {
                      setTextAnswer(e.target.value);
                    }
                  }}
                  placeholder={
                    flowStep === 'registration'
                      ? 'আপনার নাম লিখুন'
                      : flowStep === 'registration_phone' ||
                        flowStep === 'phone'
                      ? 'মোবাইল নম্বর লিখুন'
                      : flowStep === 'village'
                      ? 'গ্রামের নাম লিখুন'
                      : flowStep === 'district'
                      ? 'জেলার নাম লিখুন'
                      : flowStep === 'quantity'
                      ? 'পরিমাণ লিখুন (KG)'
                      : flowStep === 'price'
                      ? 'দাম লিখুন (BDT/KG)'
                      : flowStep === 'conversion_amount'
                      ? `পরিমাণ লিখুন (${conversionData.unit})`
                      : 'এখানে লিখুন'
                  }
                />
              )}

              {flowStep === 'date' && (
                <input
                  type="date"
                  value={listingData.harvest_date}
                  onChange={(e) =>
                    setListingData((previous) => ({
                      ...previous,
                      harvest_date: e.target.value,
                    }))
                  }
                />
              )}

              
              <p>{voiceStatus}</p>

              
              {[
                'registration',
                'registration_phone',
                'village',
                'district',
                'crop',
                'quantity',
                'hub',
                'grade',
                'price',
              ].includes(flowStep) && (
                <button
                  type="button"
                  onClick={
                    [
                      'registration',
                      'registration_phone',
                      'village',
                      'district',
                    ].includes(flowStep)
                      ? startRegistrationVoiceInput
                      : startCropVoiceInput
                  }
                  style={{
                    marginTop: '10px',
                    padding: '8px 14px',
                    backgroundColor: '#198754',
                    color: 'white',
                    border: 'none',
                    borderRadius: '6px',
                    cursor: 'pointer',
                  }}
                >
                  🎤 Speak / ভয়েস ইনপুট
                </button>
              )}

              {voiceAnswer && (
                <p>আপনার উত্তর: {voiceAnswer}</p>
              )}

            </>
          )}

          {screen === 'invalid' && (
            <>
              <h3>ভুল নির্বাচন!</h3>
              <p>সঠিক নম্বর বা কোড লিখুন।</p>
            </>
          )}
        </div>

        <div className="phone-controls">
          <button onClick={handleBack}>Back</button>
          <button onClick={handleCall}>Call / OK</button>
        </div>

        <div className="phone-keypad">
          {[
            ['1', ''],
            ['2', 'ABC'],
            ['3', 'DEF'],
            ['4', 'GHI'],
            ['5', 'JKL'],
            ['6', 'MNO'],
            ['7', 'PQRS'],
            ['8', 'TUV'],
            ['9', 'WXYZ'],
            ['*', ''],
            ['0', '+'],
            ['#', ''],
          ].map(([key, letters]) => (
            <button
              key={key}
              onClick={() => handleKeyPress(key)}
            >
              <strong>{key}</strong>
              <small>{letters}</small>
            </button>
          ))}
        </div>

        <button
          className="clear-key"
          onClick={() => {
            if (isTextEntry) {
              setTextAnswer((previous) =>
                previous.slice(0, -1)
              );
            } else {
              setDialInput((previous) =>
                previous.slice(0, -1)
              );
            }
          }}
        >
          Clear
        </button>
      </div>
    </div>
  );
}
